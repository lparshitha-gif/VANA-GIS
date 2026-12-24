from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify, abort
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename
from functools import wraps
from pathlib import Path
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from werkzeug.middleware.proxy_fix import ProxyFix
from contextlib import contextmanager
import sqlite3, os, uuid, math, json, time
import re

ROOT=Path(__file__).resolve().parent
DB=ROOT/"vana.db"
UPLOAD=ROOT/"static/uploads"
UPLOAD.mkdir(parents=True,exist_ok=True)
app=Flask(__name__)
app.secret_key = os.environ.get("VANA_SECRET")
if not app.secret_key:
    raise RuntimeError("VANA_SECRET environment variable is required.")
if os.environ.get("VANA_TRUST_PROXY","0")=="1":
    app.wsgi_app=ProxyFix(app.wsgi_app,x_proto=1)
app.config["MAX_CONTENT_LENGTH"]=12*1024*1024
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("VANA_COOKIE_SECURE","0")=="1"
)
app.config["GEOCODER_URL"]=os.environ.get("VANA_GEOCODER_URL","https://nominatim.openstreetmap.org/search")
app.config["GEOCODER_USER_AGENT"]=os.environ.get("VANA_GEOCODER_USER_AGENT","VANA-GIS-prototype/1.0")

@contextmanager
def connect():
    c=sqlite3.connect(DB)
    c.row_factory=sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()

def init():
    with connect() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,username TEXT UNIQUE,password TEXT,role TEXT);
        CREATE TABLE IF NOT EXISTS applications(
          id INTEGER PRIMARY KEY, app_no TEXT UNIQUE, user_id INTEGER, applicant TEXT, phone TEXT,
          species TEXT, tree_count INTEGER, reason TEXT, state TEXT, district TEXT, locality TEXT,
          lat REAL, lng REAL, photo TEXT,
          status TEXT DEFAULT 'Submitted', note TEXT DEFAULT '', approved_count INTEGER,
          radius REAL, validity INTEGER, created TEXT, updated TEXT, assisted_by TEXT);
        CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,app_id INTEGER,actor TEXT,action TEXT,detail TEXT,created TEXT);
        CREATE TABLE IF NOT EXISTS approved_trees(id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL, tree_code TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, created TEXT NOT NULL, UNIQUE(app_id, tree_code));
        CREATE TABLE IF NOT EXISTS support_messages(
          id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,app_no TEXT,category TEXT NOT NULL,
          subject TEXT NOT NULL,message TEXT NOT NULL,status TEXT DEFAULT 'Open',
          reply TEXT DEFAULT '',created TEXT NOT NULL,updated TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS geocode_cache(query_key TEXT PRIMARY KEY, results TEXT NOT NULL, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS geocode_rate_limit(id INTEGER PRIMARY KEY CHECK(id=1), last_request REAL NOT NULL);
        INSERT OR IGNORE INTO geocode_rate_limit(id,last_request) VALUES(1,0);
        """)
        columns={row["name"] for row in c.execute("PRAGMA table_info(applications)")}
        if "assisted_by" not in columns:
            c.execute("ALTER TABLE applications ADD COLUMN assisted_by TEXT")
        for column in ("state","district","locality"):
            if column not in columns:
                c.execute(f"ALTER TABLE applications ADD COLUMN {column} TEXT")
        
        if os.environ.get("VANA_CREATE_DEMO_USERS") == "1":
            for name, username, password, role in [
                ("Demo Citizen", "citizen", "citizen123", "citizen"),
                ("Demo Officer", "officer", "officer123", "officer")
            ]:
                if not c.execute(
                    "SELECT id FROM users WHERE username=?", (username,)
                ).fetchone():
                    c.execute(
                        "INSERT INTO users(name,username,password,role) VALUES(?,?,?,?)",
                        (name, username, generate_password_hash(password), role)
                    )


@app.after_request
def set_security_headers(response):
    response.headers["X-Content-Type-Options"]="nosniff"
    response.headers["Referrer-Policy"]="strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"]="SAMEORIGIN"
    if request.is_secure:
        response.headers["Strict-Transport-Security"]="max-age=31536000"
    return response

def require(role=None):
    def deco(fn):
        @wraps(fn)
        def inner(*a,**k):
            if not session.get("uid"): return redirect(url_for("login"))
            if role and session.get("role")!=role: abort(403)
            return fn(*a,**k)
        return inner
    return deco

def log(c,aid,action,detail):
    c.execute("INSERT INTO audit(app_id,actor,action,detail,created) VALUES(?,?,?,?,?)",
      (aid,session.get("name","System"),action,detail,datetime.now().isoformat(timespec="seconds")))

def distance_metres(lat1,lng1,lat2,lng2):
    r=6371000; p1,p2=math.radians(lat1),math.radians(lat2); dp=math.radians(lat2-lat1); dl=math.radians(lng2-lng1)
    x=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*r*math.asin(math.sqrt(x))

def parse_tree_points(raw,centre_lat,centre_lng,radius,expected_count):
    points=[]
    for line in raw.splitlines():
        if not line.strip(): continue
        parts=[v.strip() for v in line.split(",")]
        if len(parts)!=3: raise ValueError("Use one tree per line: TREE-001, latitude, longitude.")
        code=parts[0]
        if not code or len(code)>30: raise ValueError("Each tree needs a short ID, such as TREE-001.")
        try: lat,lng=float(parts[1]),float(parts[2])
        except ValueError: raise ValueError("Tree coordinates must be numbers.")
        if not -90<=lat<=90 or not -180<=lng<=180: raise ValueError("A tree has invalid GPS coordinates.")
        if distance_metres(centre_lat,centre_lng,lat,lng)>radius: raise ValueError(f"{code} is outside the approved site radius.")
        points.append((code,lat,lng))
    if len(points)!=expected_count: raise ValueError(f"Enter exactly {expected_count} individual tree locations.")
    if len({p[0] for p in points})!=len(points): raise ValueError("Tree IDs must be unique within this application.")
    return points

@app.route("/")
def home(): return render_template("index.html")

@app.route("/track",methods=["GET","POST"])
def track():
    app_no=request.values.get("app_no","").strip().upper()
    result=None
    history=[]
    searched=False
    if app_no:
        searched=True
        with connect() as c:
            result=c.execute("SELECT id,app_no,status,updated FROM applications WHERE app_no=?",(app_no,)).fetchone()
            if result:
                history=c.execute(
                    "SELECT action,created FROM audit WHERE app_id=? ORDER BY id",
                    (result["id"],)
                ).fetchall()
    return render_template("track.html",app_no=app_no,result=result,history=history,searched=searched)

@app.route("/login",methods=["GET","POST"])
def login():
    username=request.form.get("username","").strip().lower()
    role=request.form.get("role","citizen")
    if role not in {"citizen","officer"}:
        role="citizen"
    if request.method=="POST":
        with connect() as c: u=c.execute("SELECT * FROM users WHERE username=?",(username,)).fetchone()
        if u and u["role"]==role and check_password_hash(u["password"],request.form.get("password","")):
            session.update(uid=u["id"],name=u["name"],role=u["role"])
            return redirect(url_for("citizen" if u["role"]=="citizen" else "officer"))
        flash("Login failed. Check your credentials and selected role.")
    return render_template("login.html",username=username,role=role)

@app.route("/register",methods=["GET","POST"])
def register():
    if session.get("uid"):
        return redirect(url_for("citizen" if session.get("role")=="citizen" else "officer"))
    name=request.form.get("name","").strip()
    username=request.form.get("username","").strip().lower()
    if request.method=="POST":
        password=request.form.get("password","")
        confirm_password=request.form.get("confirm_password","")
        if not name or len(name)>100:
            flash("Enter your name using no more than 100 characters.")
        elif not re.fullmatch(r"[a-z0-9_.-]{3,32}",username):
            flash("Choose a username with 3–32 letters, numbers, dots, underscores or hyphens.")
        elif len(password)<8 or len(password)>128:
            flash("Choose a password between 8 and 128 characters.")
        elif password!=confirm_password:
            flash("The password confirmation does not match.")
        else:
            try:
                with connect() as c:
                    cur=c.execute("INSERT INTO users(name,username,password,role) VALUES(?,?,?,?)",
                                  (name,username,generate_password_hash(password),"citizen"))
            except sqlite3.IntegrityError:
                flash("That username is already registered. Sign in or choose another.")
            else:
                session.update(uid=cur.lastrowid,name=name,role="citizen")
                flash("Your citizen account is ready.")
                return redirect(url_for("citizen"))
    return render_template("register.html",name=name,username=username)

@app.route("/logout")
def logout():
    session.clear()
    flash("You have been signed out.")
    return redirect("/")

@app.route("/account",methods=["GET","POST"])
@require()
def account():
    with connect() as c:
        user=c.execute("SELECT id,name,username,role FROM users WHERE id=?",(session["uid"],)).fetchone()
    if not user:
        session.clear()
        flash("Your session has expired. Sign in again.")
        return redirect(url_for("login"))
    profile_name=user["name"]
    profile_username=user["username"]
    if request.method=="POST":
        name=request.form.get("name","").strip()
        username=request.form.get("username","").strip().lower()
        profile_name=name
        profile_username=username
        if not name or len(name)>100:
            flash("Enter your name using no more than 100 characters.")
        elif not re.fullmatch(r"[a-z0-9_.-]{3,32}",username):
            flash("Choose a username with 3–32 letters, numbers, dots, underscores or hyphens.")
        else:
            try:
                with connect() as c:
                    c.execute("UPDATE users SET name=?,username=? WHERE id=?",(name,username,session["uid"]))
            except sqlite3.IntegrityError:
                flash("That username is already in use. Choose another.")
            else:
                session["name"]=name
                flash("Your profile has been updated.")
                return redirect(url_for("account"))
    return render_template("account.html",user=user,profile_name=profile_name,profile_username=profile_username)

@app.route("/account/password",methods=["POST"])
@require()
def change_password():
    current_password=request.form.get("current_password","")
    new_password=request.form.get("new_password","")
    confirm_password=request.form.get("confirm_password","")
    with connect() as c:
        user=c.execute("SELECT password FROM users WHERE id=?",(session["uid"],)).fetchone()
    if not user:
        session.clear()
        flash("Your session has expired. Sign in again.")
        return redirect(url_for("login"))
    if not check_password_hash(user["password"],current_password):
        flash("The current password is incorrect.")
    elif len(new_password)<8 or len(new_password)>128:
        flash("Choose a new password between 8 and 128 characters.")
    elif new_password!=confirm_password:
        flash("The new password confirmation does not match.")
    else:
        with connect() as c:
            c.execute("UPDATE users SET password=? WHERE id=?",(generate_password_hash(new_password),session["uid"]))
        flash("Your password has been changed.")
        return redirect(url_for("account"))
    return redirect(url_for("account"))

@app.route("/citizen")
@require("citizen")
def citizen():
    return render_citizen()

def render_citizen(message=None,draft=None):
    if message:
        flash(message)
    with connect() as c:
        rows=c.execute("SELECT * FROM applications WHERE user_id=? ORDER BY id DESC",(session["uid"],)).fetchall()
    return render_template("citizen.html",rows=rows,draft=draft or {})

@app.route("/api/geocode",methods=["POST"])
@require("citizen")
def geocode():
    data=request.get_json(silent=True)
    if not isinstance(data,dict):
        return jsonify(error="Enter a state, district, and locality before searching."),400
    parts=[]
    for field,max_length in (("locality",160),("district",100),("state",100)):
        value=data.get(field)
        if not isinstance(value,str) or not value.strip() or len(value.strip())>max_length:
            return jsonify(error="Enter a valid state, district, and locality before searching."),400
        parts.append(value.strip())
    query=", ".join(parts+["India"])
    query_key=query.casefold()
    with connect() as c:
        cached=c.execute("SELECT results FROM geocode_cache WHERE query_key=?",(query_key,)).fetchone()
    if cached:
        return jsonify(results=json.loads(cached["results"]),cached=True)

    params=urlencode({"q":query,"format":"jsonv2","limit":5,"countrycodes":"in"})
    target=app.config["GEOCODER_URL"]+"?"+params
    external_request=Request(target,headers={
        "User-Agent":app.config["GEOCODER_USER_AGENT"],
        "Accept":"application/json"
    })
    with connect() as c:
        c.execute("BEGIN IMMEDIATE")
        row=c.execute("SELECT last_request FROM geocode_rate_limit WHERE id=1").fetchone()
        now=time.time()
        request_at=max(now,float(row["last_request"])+1.0)
        c.execute("UPDATE geocode_rate_limit SET last_request=? WHERE id=1",(request_at,))
        c.commit()
    delay=request_at-time.time()
    if delay>0:
        time.sleep(delay)
    try:
        with urlopen(external_request,timeout=8) as response:
            payload=json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        app.logger.warning("Geocoder returned HTTP %s",error.code)
        return jsonify(error="Address search is temporarily unavailable. Choose the point on the map instead."),502
    except (URLError,TimeoutError,json.JSONDecodeError) as error:
        app.logger.warning("Geocoder request failed: %s",type(error).__name__)
        return jsonify(error="Address search is temporarily unavailable. Choose the point on the map instead."),502
    if not isinstance(payload,list):
        app.logger.warning("Geocoder returned an unexpected response shape")
        return jsonify(error="Address search returned an invalid response. Choose the point on the map instead."),502
    results=[]
    for item in payload[:5]:
        if not isinstance(item,dict):
            continue
        try:
            lat,lng=float(item["lat"]),float(item["lon"])
        except (KeyError,TypeError,ValueError):
            continue
        if not -90<=lat<=90 or not -180<=lng<=180:
            continue
        zoom=item.get("zoom")
        try:
            zoom=int(zoom)
        except (TypeError,ValueError):
            zoom=None
        results.append({"lat":lat,"lng":lng,"display_name":str(item.get("display_name",""))[:500],"zoom":zoom})
    encoded=json.dumps(results,ensure_ascii=False)
    with connect() as c:
        c.execute("INSERT OR REPLACE INTO geocode_cache(query_key,results,created) VALUES(?,?,?)",
                  (query_key,encoded,datetime.now().isoformat(timespec="seconds")))
    return jsonify(results=results,cached=False)

@app.route("/help")
def help_page():
    return render_help()

def render_help(message=None,draft=None):
    if message:
        flash(message)
    messages=[]
    if session.get("role")=="citizen":
        with connect() as c:
            messages=c.execute("SELECT * FROM support_messages WHERE user_id=? ORDER BY updated DESC",(session["uid"],)).fetchall()
    return render_template("help.html",messages=messages,draft=draft or {})

@app.route("/help/submit",methods=["POST"])
@require("citizen")
def submit_support_message():
    category=request.form.get("category","")
    subject=request.form.get("subject","").strip()
    message=request.form.get("message","").strip()
    app_no=request.form.get("app_no","").strip().upper()
    if category not in {"Application","Account access","Map or location","Other"}:
        return render_help("Choose a valid help topic.",request.form)
    if not subject or len(subject)>120:
        return render_help("Enter a subject using no more than 120 characters.",request.form)
    if not message or len(message)>3000:
        return render_help("Enter a message using no more than 3,000 characters.",request.form)
    if app_no:
        with connect() as c:
            owned=c.execute("SELECT 1 FROM applications WHERE app_no=? AND user_id=?",(app_no,session["uid"])).fetchone()
        if not owned:
            return render_help("That application ID was not found in your account. Check it or leave the field blank.",request.form)
    now=datetime.now().isoformat(timespec="seconds")
    with connect() as c:
        c.execute("""INSERT INTO support_messages(user_id,app_no,category,subject,message,status,reply,created,updated)
          VALUES(?,?,?,?,?,'Open','',?,?)""",(session["uid"],app_no or None,category,subject,message,now,now))
    flash("Your message was received. Check Help & support in your portal for an officer reply; no email or SMS alert is sent.")
    return redirect(url_for("help_page"))

@app.route("/support/<int:message_id>",methods=["GET","POST"])
@require("officer")
def support_detail(message_id):
    with connect() as c:
        message=c.execute("""SELECT s.*,u.name AS applicant FROM support_messages s
          JOIN users u ON u.id=s.user_id WHERE s.id=?""",(message_id,)).fetchone()
    if not message:
        abort(404)
    if request.method=="POST":
        reply=request.form.get("reply","").strip()
        if not reply or len(reply)>3000:
            flash("Enter an officer reply using no more than 3,000 characters.")
            return redirect(url_for("support_detail",message_id=message_id))
        now=datetime.now().isoformat(timespec="seconds")
        with connect() as c:
            c.execute("UPDATE support_messages SET reply=?,status='Answered',updated=? WHERE id=?",(reply,now,message_id))
        flash("Your reply is saved and visible in the citizen's Help & support page.")
        return redirect(url_for("support_detail",message_id=message_id))
    return render_template("support_detail.html",message=message)

@app.route("/apply",methods=["POST"])
@require("citizen")
def apply():
    species=request.form.get("species","").strip()
    reason=request.form.get("reason","").strip()
    phone=request.form.get("phone","").strip()
    state=request.form.get("state","").strip()
    district=request.form.get("district","").strip()
    locality=request.form.get("locality","").strip()
    if not species or len(species)>120 or not reason or len(reason)>3000:
        return render_citizen("Enter a tree species and a reason using no more than 3,000 characters.",request.form)
    if len(phone)>40:
        return render_citizen("Enter a contact phone number using no more than 40 characters.",request.form)
    if not state or len(state)>100 or not district or len(district)>100 or not locality or len(locality)>160:
        return render_citizen("Enter a valid state, district, and area or locality.",request.form)
    if request.form.get("location_confirmed")!="yes":
        return render_citizen("Confirm the map pin marks the actual tree location before submitting.",request.form)
    try:
        n=int(request.form.get("tree_count","")); lat=float(request.form.get("lat","")); lng=float(request.form.get("lng",""))
        if not 1<=n<=100 or not -90<=lat<=90 or not -180<=lng<=180: raise ValueError()
    except (TypeError,ValueError):
        return render_citizen("Enter a valid tree count and select the tree location on the map.",request.form)
    photo=request.files.get("photo"); filename=None
    assisted_by=request.form.get("assisted_by","").strip()
    if request.form.get("assisted") and (not assisted_by or len(assisted_by)>120):
        return render_citizen("Enter the name of the family member or help-centre operator assisting you.",request.form)
    if photo and photo.filename:
        ext=photo.filename.rsplit(".",1)[-1].lower()
        if ext not in {"jpg","jpeg","png","webp","pdf"}:
            return render_citizen("Unsupported file type. Use JPG, PNG, WEBP, or PDF and select the file again.",request.form)
        filename=uuid.uuid4().hex+"."+ext; photo.save(UPLOAD/secure_filename(filename))
    now=datetime.now().isoformat(timespec="seconds")
    app_no="VANA-"+uuid.uuid4().hex[:8].upper()
    with connect() as c:
        cur=c.execute("""INSERT INTO applications(app_no,user_id,applicant,phone,species,tree_count,reason,state,district,locality,lat,lng,photo,created,updated,assisted_by)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",(app_no,session["uid"],session["name"],
          phone,species,n,reason,state,district,locality,lat,lng,filename,now,now,assisted_by or None))
        log(c,cur.lastrowid,"Submitted","Citizen submitted application."+(f" Assisted by {assisted_by}." if assisted_by else ""))
    session.pop("application_draft",None)
    flash(f"Application submitted. Save your reference ID: {app_no}. It is now awaiting officer review.")
    return redirect("/citizen")

@app.route("/officer")
@require("officer")
def officer():
    with connect() as c:
        rows=c.execute("""SELECT * FROM applications
          ORDER BY CASE status
            WHEN 'Submitted' THEN 0
            WHEN 'Under review' THEN 1
            WHEN 'More information required' THEN 2
            ELSE 3
          END,
          CASE WHEN status IN ('Submitted','Under review','More information required') THEN created END,
          id DESC""").fetchall()
        map_applications=c.execute("""SELECT id,app_no,lat,lng,status,species,radius,state,district,locality
          FROM applications
          WHERE lat IS NOT NULL AND lng IS NOT NULL
            AND lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180
          ORDER BY id DESC""").fetchall()
        location_issues=c.execute("""SELECT COUNT(*) FROM applications
          WHERE lat IS NULL OR lng IS NULL OR lat NOT BETWEEN -90 AND 90 OR lng NOT BETWEEN -180 AND 180""").fetchone()[0]
        trees=c.execute("""SELECT t.app_id,t.tree_code,t.lat,t.lng,a.status
          FROM approved_trees t JOIN applications a ON a.id=t.app_id
          WHERE a.status='Approved' ORDER BY t.app_id,t.tree_code""").fetchall()
        support_rows=c.execute("""SELECT s.id,s.subject,s.category,s.status,s.updated,u.name AS applicant
          FROM support_messages s JOIN users u ON u.id=s.user_id ORDER BY s.updated DESC LIMIT 50""").fetchall()
    map_data={
        "applications":[dict(row) for row in map_applications],
        "trees":[dict(row) for row in trees],
        "location_issues":location_issues
    }
    return render_template("officer.html",rows=rows,map_data=map_data,support_rows=support_rows)

@app.route("/application/<int:aid>")
@require()
def detail(aid):
    with connect() as c:
        a=c.execute("SELECT * FROM applications WHERE id=?",(aid,)).fetchone()
        logs=c.execute("SELECT * FROM audit WHERE app_id=? ORDER BY id",(aid,)).fetchall()
        trees=c.execute("SELECT * FROM approved_trees WHERE app_id=? ORDER BY tree_code",(aid,)).fetchall()
    if not a: abort(404)
    if session["role"]=="citizen" and a["user_id"]!=session["uid"]: abort(403)
    return render_template("detail.html",a=a,logs=logs,trees=trees)

@app.route("/application/<int:aid>/decision",methods=["POST"])
@require("officer")
def decision(aid):
    status=request.form.get("status","").strip()
    note=request.form.get("note","").strip()
    if status not in {"Under review","Approved","Rejected","More information required"} or not note:
        flash("Choose a valid review status and provide an explanation."); return redirect(url_for("detail",aid=aid))
    count=radius=days=None
    with connect() as c:
        a=c.execute("SELECT * FROM applications WHERE id=?",(aid,)).fetchone()
        if not a: abort(404)
        tree_points=[]
        if status=="Approved":
            try:
                count=int(request.form["approved_count"]); radius=float(request.form["radius"]); days=int(request.form["validity"])
                if count<1 or radius<=0 or days<1: raise ValueError("Enter positive approval values.")
                if count>a["tree_count"]: raise ValueError("Approved count cannot exceed requested count.")
                tree_points=parse_tree_points(request.form.get("tree_points",""),a["lat"],a["lng"],radius,count)
            except ValueError as e:
                flash(str(e) or "Enter valid approval details and tree coordinates."); return redirect(url_for("detail",aid=aid))
        now=datetime.now().isoformat(timespec="seconds")
        c.execute("UPDATE applications SET status=?,note=?,approved_count=?,radius=?,validity=?,updated=? WHERE id=?",(status,note,count,radius,days,now,aid))
        c.execute("DELETE FROM approved_trees WHERE app_id=?",(aid,))
        for code,lat,lng in tree_points: c.execute("INSERT INTO approved_trees(app_id,tree_code,lat,lng,created) VALUES(?,?,?,?,?)",(aid,code,lat,lng,now))
        log(c,aid,status,note+(f" Individual tree locations saved: {len(tree_points)}." if tree_points else ""))
    flash("Decision saved and visible to applicant."); return redirect(url_for("detail",aid=aid))

@app.route("/api/applications")
@require("officer")
def api():
    with connect() as c: rows=c.execute("SELECT app_no,status,updated FROM applications ORDER BY id DESC").fetchall()
    return jsonify([dict(x) for x in rows])

init()
if __name__=="__main__":
    app.run(debug=os.environ.get("VANA_DEBUG","0")=="1")
