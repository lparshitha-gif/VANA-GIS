function toggleLang(){const current=localStorage.getItem("vanaLang")==="ta"?"en":"ta";localStorage.setItem("vanaLang",current);const button=document.getElementById("lang");if(button)button.textContent=current==="ta"?"English":"தமிழ்";alert(current==="ta"?"தமிழ் மொழித் தேர்வு சேமிக்கப்பட்டது. சில முன்மாதிரி உள்ளடக்கங்கள் இன்னும் ஆங்கிலத்தில் உள்ளன.":"English selected. Some prototype content is still in English.");}

function addMapLayers(map,overlays){
  const imagery=L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{attribution:"Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",maxZoom:19});
  const streets=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{attribution:"© OpenStreetMap",maxZoom:19});
  L.control.layers({"Satellite imagery (not live)":imagery,"Street map":streets},overlays||{},{collapsed:true}).addTo(map);
  L.control.scale({metric:true,imperial:false}).addTo(map);
  streets.addTo(map);
}
function escapeMapHtml(value){return String(value==null?"":value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
function siteStatusColor(status){
  if(status==="Under review")return "#376caa";
  if(status==="Approved")return "#2176ae";
  if(status==="Rejected")return "#c7473b";
  if(status==="More information required")return "#8055a5";
  return "#d59414";
}
function createTreeIcon(number){
  return L.divIcon({className:"tree-id-marker-wrap",html:"<span class=\"tree-id-marker\">"+number+"</span>",iconSize:[30,30],iconAnchor:[15,15]});
}

document.addEventListener("DOMContentLoaded",()=>{
  const languageButton=document.getElementById("lang");
  if(languageButton)languageButton.textContent=localStorage.getItem("vanaLang")==="ta"?"English":"தமிழ்";
  document.querySelectorAll("[data-toggle-password]").forEach(button=>button.addEventListener("click",()=>{
    const input=document.getElementById(button.dataset.togglePassword);
    if(!input)return;
    const show=input.type==="password";
    input.type=show?"text":"password";
    button.textContent=show?"Hide":"Show";
    button.setAttribute("aria-label",show?"Hide password":"Show password");
  }));
  const citizenSearch=document.getElementById("citizenRequestSearch"),citizenStatus=document.getElementById("citizenStatusFilter");
  if(citizenSearch&&citizenStatus){
    const cards=Array.from(document.querySelectorAll(".citizen-request-card")),empty=document.getElementById("citizenRequestEmpty"),count=document.getElementById("citizenRequestCount");
    const filterRequests=()=>{
      const query=citizenSearch.value.trim().toLowerCase(),status=citizenStatus.value;
      let visible=0;
      cards.forEach(card=>{
        const match=(status==="all"||card.dataset.status===status)&&card.dataset.search.toLowerCase().includes(query);
        card.hidden=!match;if(match)visible++;
      });
      empty.hidden=visible!==0;
      count.textContent=visible+" of "+cards.length+" shown";
    };
    citizenSearch.addEventListener("input",filterRequests);
    citizenStatus.addEventListener("change",filterRequests);
  }
  const officerSearch=document.getElementById("officerRequestSearch"),officerStatus=document.getElementById("officerStatusFilter");
  if(officerSearch&&officerStatus){
    const rows=Array.from(document.querySelectorAll(".officer-application-row")),empty=document.getElementById("officerRequestEmpty"),count=document.getElementById("officerRequestCount");
    const filterApplications=()=>{
      const query=officerSearch.value.trim().toLowerCase(),status=officerStatus.value;
      let visible=0;
      rows.forEach(row=>{
        const match=(status==="all"||row.dataset.status===status)&&row.dataset.search.toLowerCase().includes(query);
        row.hidden=!match;if(match)visible++;
      });
      empty.hidden=visible!==0;
      count.textContent=visible+" of "+rows.length+" shown";
    };
    officerSearch.addEventListener("input",filterApplications);
    officerStatus.addEventListener("change",filterApplications);
  }
  if(window.L){
    const publicMap=document.getElementById("publicMap");
    if(publicMap){
      const map=L.map(publicMap).setView([22.9734,78.6569],5);
      addMapLayers(map);
    }
    const applyMap=document.getElementById("applyMap");
    if(applyMap){
      const latitude=document.getElementById("lat"),longitude=document.getElementById("lng");
      const locationConfirmed=document.getElementById("locationConfirmed");
      const coordinateReadout=document.getElementById("selectedCoordinates");
      const map=L.map(applyMap).setView([22.9734,78.6569],5);
      addMapLayers(map);
      let marker=null;
      let locationSynced=false;
      const screen=()=>{
        const status=document.getElementById("gisStatus");
        status.className="gis-status neutral";
        status.textContent="Eligibility is unknown: verified government GIS layers are not connected. An authorized officer must check the confirmed pin against official boundaries and rules.";
      };
      const initialLat=Number(latitude.value),initialLng=Number(longitude.value);
      if(latitude.value&&longitude.value&&Number.isFinite(initialLat)&&Number.isFinite(initialLng)&&Math.abs(initialLat)<=90&&Math.abs(initialLng)<=180){
          const initialPoint=L.latLng(initialLat,initialLng);
          map.setView(initialPoint,17);
          marker=L.marker(initialPoint).addTo(map).bindPopup("Previously selected tree location — verify it is still accurate<br>Latitude, longitude: "+initialLat.toFixed(6)+", "+initialLng.toFixed(6));
        locationSynced=true;
        coordinateReadout.textContent="Selected pin: "+initialLat.toFixed(6)+", "+initialLng.toFixed(6);
        screen();
      }
      const updateLocation=(point,label)=>{
        if(!marker)marker=L.marker(point).addTo(map);
        else marker.setLatLng(point);
        const coords=point.lat.toFixed(6)+", "+point.lng.toFixed(6);
        marker.bindPopup(escapeMapHtml(label||"Tree location")+"<br>Latitude, longitude: "+escapeMapHtml(coords));
        latitude.value=point.lat.toFixed(6);longitude.value=point.lng.toFixed(6);
        coordinateReadout.textContent="Selected pin: "+coords;
        locationSynced=true;
        locationConfirmed.checked=false;invalidateApplicationReview();screen();
        map.invalidateSize();
      };
      const clearLocationPin=()=>{
        if(marker){map.removeLayer(marker);marker=null;}
        latitude.value="";longitude.value="";locationConfirmed.checked=false;
        locationSynced=false;coordinateReadout.textContent="No tree location selected yet.";
        invalidateApplicationReview();
        document.getElementById("gisStatus").textContent="Address changed. Search again or click the map to set the tree location.";
      };
      document.getElementById("setCoordinates").addEventListener("click",()=>{
        const latText=latitude.value.trim(),lngText=longitude.value.trim();
        const lat=Number(latText),lng=Number(lngText),status=document.getElementById("gisStatus");
        if(!latText||!lngText||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){
          locationSynced=false;
          status.className="gis-status warning";
          status.textContent="Enter a valid latitude from -90 to 90 and longitude from -180 to 180.";
          return;
        }
        const point=L.latLng(lat,lng);
        map.setView(point,17);
        updateLocation(point,"Exact coordinates selected — verify this is the tree location");
      });
      [latitude,longitude].forEach(input=>input.addEventListener("input",()=>{
        locationSynced=false;locationConfirmed.checked=false;invalidateApplicationReview();
        const status=document.getElementById("gisStatus");
        status.className="gis-status neutral";
        status.textContent="Coordinates changed. Show them on the map, then confirm the pin.";
      }));
      map.on("click",event=>updateLocation(event.latlng));
      document.getElementById("applicationForm").addEventListener("submit",event=>{
        if(!locationSynced){
          event.preventDefault();
          const status=document.getElementById("gisStatus");
          status.className="gis-status warning";
          status.textContent="Show the entered coordinates on the map and confirm the pin before submitting.";
          document.getElementById("applyMap").scrollIntoView({behavior:"smooth",block:"center"});
        }
      });
      ["state","district","locality"].forEach(id=>document.getElementById(id).addEventListener("input",()=>{
        clearLocationPin();document.getElementById("addressResults").replaceChildren();
      }));
      window.vanaSetLocation=(lat,lng)=>{const point=L.latLng(lat,lng);map.setView(point,17);updateLocation(point,"Device location — verify it is at the tree");};
      window.vanaSetAddressLocation=(lat,lng,label)=>{
        const point=L.latLng(lat,lng);map.setView(point,17);
        updateLocation(point,label);
      };
    }
    const detailMap=document.getElementById("detailMap");
    if(detailMap){
      const lat=Number(detailMap.dataset.lat),lng=Number(detailMap.dataset.lng),radius=Number(detailMap.dataset.radius),approved=detailMap.dataset.status==="Approved";
      if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){
        detailMap.textContent="No valid location coordinates were recorded for this application.";
        detailMap.classList.add("map-location-missing");
      }else{
        const map=L.map(detailMap).setView([lat,lng],17);
        addMapLayers(map);
        const siteMarker=L.circleMarker([lat,lng],{radius:8,color:"#fff",weight:2,fillColor:siteStatusColor(detailMap.dataset.status),fillOpacity:.95}).addTo(map);
        siteMarker.bindPopup("Application site: "+escapeMapHtml(detailMap.dataset.status)+"<br>Latitude, longitude: "+lat.toFixed(6)+", "+lng.toFixed(6));
        if(approved&&radius)L.circle([lat,lng],{radius,color:"#16803c",weight:3,fillColor:"#35a853",fillOpacity:.18}).addTo(map).bindPopup("Officer-approved application radius: "+radius+" metres. This is not a forest boundary.");
        const treeLats=JSON.parse(detailMap.dataset.trees||"[]"),treeLngs=JSON.parse(detailMap.dataset.treeLngs||"[]"),treeCodes=JSON.parse(detailMap.dataset.treeCodes||"[]");
        treeLats.forEach((treeLat,index)=>L.marker([treeLat,treeLngs[index]],{icon:createTreeIcon(index+1)}).addTo(map).bindPopup("Approved tree: "+escapeMapHtml(treeCodes[index]||index+1)));
      }
    }
    const officerMap=document.getElementById("officerMap"),mapDataElement=document.getElementById("officerMapData");
    if(officerMap&&mapDataElement){
      const mapData=JSON.parse(mapDataElement.textContent),map=L.map(officerMap);
      const siteLayer=L.featureGroup(),boundaryLayer=L.featureGroup(),treeLayer=L.featureGroup();
      const overlays={"Application sites by status":siteLayer,"Officer-approved application radii":boundaryLayer,"Approved individual trees":treeLayer};
      addMapLayers(map,overlays);
      [siteLayer,boundaryLayer,treeLayer].forEach(layer=>layer.addTo(map));
      const treesByApplication={};
      mapData.trees.forEach(tree=>{
        const key=String(tree.app_id);
        if(!treesByApplication[key])treesByApplication[key]=[];
        treesByApplication[key].push(tree);
      });
      const renderFeatures=()=>{
        siteLayer.clearLayers();boundaryLayer.clearLayers();treeLayer.clearLayers();
        const filter=document.getElementById("mapStatusFilter").value;
        const visibleApplications=mapData.applications.filter(application=>
          application.lat!==null&&application.lng!==null&&Number.isFinite(Number(application.lat))&&Number.isFinite(Number(application.lng))&&
          Math.abs(Number(application.lat))<=90&&Math.abs(Number(application.lng))<=180&&
          (filter==="all"||application.status===filter)
        );
        visibleApplications.forEach(application=>{
          const point=[Number(application.lat),Number(application.lng)],color=siteStatusColor(application.status);
          const site=L.circleMarker(point,{radius:8,color:"#fff",weight:2,fillColor:color,fillOpacity:.96}).addTo(siteLayer);
          const address=[application.locality,application.district,application.state].filter(Boolean).join(", ");
          const coordinates=Number(application.lat).toFixed(6)+", "+Number(application.lng).toFixed(6);
          site.bindPopup("<strong>"+escapeMapHtml(application.app_no)+"</strong><br>"+escapeMapHtml(application.species)+"<br>Status: "+escapeMapHtml(application.status)+(address?"<br>"+escapeMapHtml(address):"")+"<br>Latitude, longitude: "+escapeMapHtml(coordinates)+"<br><a href=\"/application/"+encodeURIComponent(application.id)+"\">Open review record →</a>");
          const radius=Number(application.radius);
          if(application.status==="Approved"&&radius>0){
            L.circle(point,{radius,color:"#16803c",weight:3,fillColor:"#35a853",fillOpacity:.16}).addTo(boundaryLayer)
              .bindPopup("Officer-approved application radius · "+escapeMapHtml(application.app_no)+" · "+radius+" metres. Not a forest boundary.");
          }
          const trees=treesByApplication[String(application.id)]||[];
          trees.forEach((tree,index)=>{
            const marker=L.marker([Number(tree.lat),Number(tree.lng)],{icon:createTreeIcon(index+1)}).addTo(treeLayer);
            marker.bindPopup("Approved tree "+(index+1)+": "+escapeMapHtml(tree.tree_code)+"<br>"+escapeMapHtml(application.app_no));
          });
        });
      };
      renderFeatures();
      document.getElementById("mapStatusFilter").addEventListener("change",renderFeatures);
      const coordinates=mapData.applications
        .filter(application=>application.lat!==null&&application.lng!==null&&Number.isFinite(Number(application.lat))&&Number.isFinite(Number(application.lng))&&Math.abs(Number(application.lat))<=90&&Math.abs(Number(application.lng))<=180)
        .map(application=>[Number(application.lat),Number(application.lng)]);
      if(coordinates.length===1)map.setView(coordinates[0],14);
      else if(coordinates.length>1)map.fitBounds(L.latLngBounds(coordinates).pad(.15),{maxZoom:13});
      else map.setView([22.9734,78.6569],5);
    }
  }
  const assisted=document.getElementById("assisted"),helperWrap=document.getElementById("helperNameWrap"),helperName=document.getElementById("assistedBy");
  if(assisted&&helperWrap&&helperName)assisted.addEventListener("change",()=>{helperWrap.hidden=!assisted.checked;helperName.required=assisted.checked;if(!assisted.checked)helperName.value="";});
  const confirmation=document.getElementById("confirmApplication"),submitButton=document.getElementById("submitApplication");
  if(confirmation&&submitButton)confirmation.addEventListener("change",()=>{submitButton.disabled=!confirmation.checked;});
  const voiceLanguage=document.getElementById("voiceLanguage");
  if(voiceLanguage)voiceLanguage.addEventListener("change",updateVoiceLanguageStatus);
  const applicationForm=document.getElementById("applicationForm");
  if(applicationForm){
    applicationForm.addEventListener("focusin",event=>announceFieldPrompt(event.target));
    applicationForm.addEventListener("click",event=>{
      const field=event.target.closest("input,textarea,select");
      if(field&&field===document.activeElement)announceFieldPrompt(field);
    });
    applicationForm.addEventListener("submit",event=>{
      const latitude=document.getElementById("lat").value,longitude=document.getElementById("lng").value;
      if(!latitude||!longitude){
        event.preventDefault();
        const status=document.getElementById("gisStatus");
        status.textContent="Find the area or click the map to set the tree pin before submitting.";
        document.getElementById("applyMap").scrollIntoView({behavior:"smooth",block:"center"});
      }
    });
  }
  const startTreeCameraButton=document.getElementById("startTreeCamera"),captureTreePhotoButton=document.getElementById("captureTreePhoto"),stopTreeCameraButton=document.getElementById("stopTreeCamera"),treeCameraVideo=document.getElementById("treeCameraPreview"),treeCameraStatus=document.getElementById("treeCameraStatus"),photoInput=document.getElementById("photo");
  if(startTreeCameraButton&&captureTreePhotoButton&&stopTreeCameraButton&&treeCameraVideo&&treeCameraStatus&&photoInput){
    startTreeCameraButton.addEventListener("click",startTreeCamera);
    captureTreePhotoButton.addEventListener("click",captureTreePhoto);
    stopTreeCameraButton.addEventListener("click",()=>stopTreeCamera());
    photoInput.addEventListener("change",()=>{
      if(capturedTreePhoto&&photoInput.files[0]!==capturedTreePhoto){
        capturedTreePhoto=null;
        clearCapturedTreePhoto();
      }
      if(photoInput.files[0])treeCameraStatus.textContent="Selected file: "+photoInput.files[0].name+". It will be attached when you submit.";
    });
    window.addEventListener("pagehide",()=>stopTreeCamera(false));
  }
  const startCameraButton=document.getElementById("startLocalCamera"),stopCameraButton=document.getElementById("stopLocalCamera"),cameraVideo=document.getElementById("localCameraPreview"),cameraStatus=document.getElementById("localCameraStatus");
  if(startCameraButton&&stopCameraButton&&cameraVideo&&cameraStatus){
    startCameraButton.addEventListener("click",startLocalCamera);
    stopCameraButton.addEventListener("click",()=>stopLocalCamera());
    window.addEventListener("pagehide",()=>stopLocalCamera(false));
  }
});

let treeCameraStream=null;
let capturedTreePhoto=null;
let capturedTreePhotoUrl=null;
async function startTreeCamera(){
  const startButton=document.getElementById("startTreeCamera"),captureButton=document.getElementById("captureTreePhoto"),stopButton=document.getElementById("stopTreeCamera"),video=document.getElementById("treeCameraPreview"),status=document.getElementById("treeCameraStatus");
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    status.textContent="Camera access is unavailable in this browser. Use the photo upload field instead.";
    return;
  }
  startButton.disabled=true;status.textContent="Waiting for camera permission…";
  try{
    treeCameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    video.srcObject=treeCameraStream;video.hidden=false;
    await video.play();
    captureButton.disabled=false;stopButton.disabled=false;
    status.textContent="Camera is on. Frame the tree, then capture a photo.";
  }catch(error){
    if(treeCameraStream){treeCameraStream.getTracks().forEach(track=>track.stop());treeCameraStream=null;}
    video.srcObject=null;video.hidden=true;startButton.disabled=false;
    if(error.name==="NotAllowedError")status.textContent="Camera permission was denied. Allow camera access in the browser or use the photo upload field.";
    else if(error.name==="NotFoundError")status.textContent="No camera was found on this device. Use the photo upload field instead.";
    else status.textContent="Could not start the camera ("+error.name+"). Use the photo upload field instead.";
  }
}
function captureTreePhoto(){
  const video=document.getElementById("treeCameraPreview"),canvas=document.createElement("canvas"),status=document.getElementById("treeCameraStatus"),photoInput=document.getElementById("photo"),preview=document.getElementById("capturedTreePhoto");
  if(!treeCameraStream||!video.videoWidth||!video.videoHeight){
    status.textContent="The camera is not ready yet. Wait for the preview or use the photo upload field.";
    return;
  }
  const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
  canvas.toBlob(blob=>{
    if(!blob){status.textContent="Could not capture the image. Please try again or use the photo upload field.";return;}
    if(typeof File==="undefined"||typeof DataTransfer==="undefined"){
      status.textContent="Could not attach the captured image in this browser. Use the photo upload field instead.";
      return;
    }
    capturedTreePhoto=new File([blob],"tree-photo-"+Date.now()+".jpg",{type:"image/jpeg"});
    const transfer=new DataTransfer();transfer.items.add(capturedTreePhoto);photoInput.files=transfer.files;
    clearCapturedTreePhoto();
    capturedTreePhotoUrl=URL.createObjectURL(blob);preview.src=capturedTreePhotoUrl;preview.hidden=false;
    status.textContent="Photo captured and attached: "+capturedTreePhoto.name+". Review your application before submitting.";
  },"image/jpeg",.9);
}
function clearCapturedTreePhoto(){
  const preview=document.getElementById("capturedTreePhoto");
  if(capturedTreePhotoUrl){URL.revokeObjectURL(capturedTreePhotoUrl);capturedTreePhotoUrl=null;}
  if(preview){preview.removeAttribute("src");preview.hidden=true;}
}
function stopTreeCamera(updateStatus=true){
  if(treeCameraStream){treeCameraStream.getTracks().forEach(track=>track.stop());treeCameraStream=null;}
  const startButton=document.getElementById("startTreeCamera"),captureButton=document.getElementById("captureTreePhoto"),stopButton=document.getElementById("stopTreeCamera"),video=document.getElementById("treeCameraPreview"),status=document.getElementById("treeCameraStatus");
  if(video){video.srcObject=null;video.hidden=true;}
  if(startButton)startButton.disabled=false;
  if(captureButton)captureButton.disabled=true;
  if(stopButton)stopButton.disabled=true;
  if(updateStatus&&status)status.textContent=capturedTreePhoto?"Camera is off. The captured photo remains attached to your application.":"Camera is off.";
}

let localCameraStream=null;
async function startLocalCamera(){
  const startButton=document.getElementById("startLocalCamera"),stopButton=document.getElementById("stopLocalCamera"),video=document.getElementById("localCameraPreview"),status=document.getElementById("localCameraStatus");
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    status.textContent="Camera access is unavailable in this browser or page context. Use HTTPS or localhost, or continue without the local preview.";
    return;
  }
  startButton.disabled=true;status.textContent="Waiting for camera permission…";
  try{
    localCameraStream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    video.srcObject=localCameraStream;video.hidden=false;
    await video.play();
    stopButton.disabled=false;status.textContent="Local webcam preview is active on this device only. Nothing is being sent or recorded.";
  }catch(error){
    if(localCameraStream){localCameraStream.getTracks().forEach(track=>track.stop());localCameraStream=null;}
    video.srcObject=null;video.hidden=true;
    startButton.disabled=false;
    if(error.name==="NotAllowedError")status.textContent="Camera permission was denied. Allow camera access in the browser, then try again.";
    else if(error.name==="NotFoundError")status.textContent="No webcam was found on this device.";
    else if(error.name==="NotReadableError")status.textContent="The webcam is busy in another application. Close that app and try again.";
    else status.textContent="Could not start the webcam ("+error.name+"). Check browser permissions and try again.";
  }
}
function stopLocalCamera(updateStatus=true){
  if(localCameraStream){localCameraStream.getTracks().forEach(track=>track.stop());localCameraStream=null;}
  const startButton=document.getElementById("startLocalCamera"),stopButton=document.getElementById("stopLocalCamera"),video=document.getElementById("localCameraPreview"),status=document.getElementById("localCameraStatus");
  if(video){video.srcObject=null;video.hidden=true;}
  if(startButton)startButton.disabled=false;
  if(stopButton)stopButton.disabled=true;
  if(updateStatus&&status)status.textContent="Local webcam preview stopped.";
}

function useMyLocation(){
  const status=document.getElementById("voiceStatus");
  if(!navigator.geolocation){if(status)status.textContent="Location access is unavailable in this browser. Select the location on the map or enter coordinates manually.";return;}
  if(status)status.textContent="Requesting location permission…";
  navigator.geolocation.getCurrentPosition(position=>{
    if(window.vanaSetLocation)window.vanaSetLocation(position.coords.latitude,position.coords.longitude);
    if(status)status.textContent="Location set. Please confirm it on the map before continuing.";
  },error=>{
    if(status)status.textContent=error.code===1?"Location permission was denied. Select the location on the map or enter coordinates manually.":"Could not get your location. Select the location on the map or enter coordinates manually.";
  },{enableHighAccuracy:true,timeout:10000});
}

const addressSearchCache=new Map();
async function findAddressOnMap(){
  const state=document.getElementById("state").value.trim(),district=document.getElementById("district").value.trim(),locality=document.getElementById("locality").value.trim();
  const results=document.getElementById("addressResults"),searchButton=document.getElementById("findAddress"),status=document.getElementById("gisStatus");
  if(!state||!district||!locality){
    results.textContent="Enter the state, district, and area/locality before searching.";
    return;
  }
  const queryKey=[locality,district,state,"India"].join(", ").toLowerCase();
  searchButton.disabled=true;results.textContent="Searching for a likely map location…";
  status.textContent="Address lookup is approximate. Select the correct match, then verify the exact tree point on the map.";
  try{
    let responseData=addressSearchCache.get(queryKey);
    if(!responseData){
      const response=await fetch("/api/geocode",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({state,district,locality})});
      responseData=await response.json();
      if(!response.ok)throw new Error(responseData.error||"Address search failed. Choose the point on the map instead.");
      addressSearchCache.set(queryKey,responseData);
    }
    if([document.getElementById("locality").value.trim(),document.getElementById("district").value.trim(),document.getElementById("state").value.trim(),"India"].join(", ").toLowerCase()!==queryKey){
      results.textContent="The address changed during lookup. Search again to avoid using a stale match.";
      return;
    }
    results.replaceChildren();
    if(!responseData.results.length){
      results.textContent="No match found. Refine the locality or click the map to place the tree pin.";
      status.textContent="No approximate match was found. You can still select the tree point directly on the map.";
      return;
    }
    const instruction=document.createElement("p");
    instruction.className="muted";instruction.textContent="Choose the closest match. It may be a locality center; verify the exact tree point on the map.";
    results.appendChild(instruction);
    responseData.results.forEach(result=>{
      const button=document.createElement("button");
      button.type="button";button.className="address-result";
      button.textContent=result.display_name||"Unnamed map result";
      button.addEventListener("click",()=>{
        if(window.vanaSetAddressLocation){
          window.vanaSetAddressLocation(Number(result.lat),Number(result.lng),result.display_name);
          status.textContent="Predicted area selected. Click the map to move the pin to the actual tree, then confirm the pin below.";
        }else status.textContent="The map is unavailable. Try reloading the page or placing the point manually.";
      });
      results.appendChild(button);
    });
  }catch(error){
    results.textContent=error instanceof Error?error.message:"Address search failed. Choose the point on the map instead.";
    status.textContent="Address search failed. You can still place the tree pin manually on the map.";
  }finally{
    searchButton.disabled=false;
  }
}

const voiceQuestions=[
  {id:"species",prompt:"Which tree do you want permission for?",promptTa:"எந்த மரத்திற்கு அனுமதி வேண்டும்? மரத்தின் பெயரைச் சொல்லவும்."},
  {id:"tree_count",prompt:"How many trees are you requesting permission to remove?",promptTa:"எத்தனை மரங்களை அகற்ற அனுமதி கேட்கிறீர்கள்? எண்ணைச் சொல்லவும்."},
  {id:"state",prompt:"Which state in India is the tree located in?",promptTa:"மரம் எந்த மாநிலத்தில் உள்ளது?"},
  {id:"district",prompt:"Which district is the tree located in?",promptTa:"மரம் எந்த மாவட்டத்தில் உள்ளது?"},
  {id:"locality",prompt:"What is the area or locality where the tree is located?",promptTa:"மரம் உள்ள பகுதி அல்லது உள்ளூரின் பெயர் என்ன?"},
  {id:"reason",prompt:"Why do you need to remove the tree or trees?",promptTa:"மரத்தை அல்லது மரங்களை அகற்ற வேண்டிய காரணத்தைச் சொல்லவும்."}
];
const fieldPrompts={
  species:{en:"Say or type the name of the tree you want permission for.",ta:"அனுமதி கேட்கும் மரத்தின் பெயரைச் சொல்லவும் அல்லது தட்டச்சு செய்யவும்."},
  tree_count:{en:"Say or enter how many trees you are requesting permission to remove.",ta:"எத்தனை மரங்களை அகற்ற அனுமதி கேட்கிறீர்கள் என்பதைச் சொல்லவும் அல்லது உள்ளிடவும்."},
  state:{en:"Enter the state in India where the tree is located.",ta:"மரம் உள்ள இந்திய மாநிலத்தின் பெயரை உள்ளிடவும் அல்லது சொல்லவும்."},
  district:{en:"Enter the district where the tree is located.",ta:"மரம் உள்ள மாவட்டத்தின் பெயரை உள்ளிடவும் அல்லது சொல்லவும்."},
  locality:{en:"Enter the area, village, ward, or locality where the tree is located.",ta:"மரம் உள்ள பகுதி, கிராமம், வார்டு அல்லது உள்ளூரின் பெயரை உள்ளிடவும் அல்லது சொல்லவும்."},
  reason:{en:"Explain why you need to remove the tree or trees.",ta:"மரத்தை அல்லது மரங்களை அகற்ற வேண்டிய காரணத்தைச் சொல்லவும் அல்லது தட்டச்சு செய்யவும்."},
  phone:{en:"Enter a phone number where the reviewing office can contact you. This is optional.",ta:"விண்ணப்பம் குறித்து தொடர்புகொள்ள வேண்டிய தொலைபேசி எண்ணை உள்ளிடவும். இது விருப்பத்தேர்வு."},
  locationConfirmed:{en:"Confirm only after checking that the map pin marks the actual tree location.",ta:"வரைபடக் குறியீடு மரத்தின் உண்மையான இருப்பிடத்தைக் காட்டுவதைச் சரிபார்த்த பிறகே உறுதிப்படுத்தவும்."},
  photo:{en:"Choose a photo of the tree or a supporting document. This is optional.",ta:"மரத்தின் புகைப்படம் அல்லது ஆதார ஆவணத்தைத் தேர்ந்தெடுக்கவும். இது விருப்பத்தேர்வு."},
  assistedBy:{en:"Enter the name of the family member or help-centre operator assisting you.",ta:"உங்களுக்கு உதவும் குடும்ப உறுப்பினர் அல்லது உதவி மையப் பணியாளரின் பெயரை உள்ளிடவும்."},
  confirmApplication:{en:"Confirm only after you have checked all the application details.",ta:"விண்ணப்பத்தின் அனைத்து விவரங்களையும் சரிபார்த்த பிறகே உறுதிப்படுத்தவும்."}
};
let lastPromptField=null,lastPromptTime=0,voiceQuestionIndex=0,speechPromptId=0;
let voiceGuideActive=false,voiceGuideRun=0,voiceGuideTimer=null,currentVoiceRecognition=null;
function updateVoiceGuideButtons(){
  const startButton=document.getElementById("startVoiceGuide"),stopButton=document.getElementById("stopVoiceGuide");
  if(startButton)startButton.disabled=voiceGuideActive;
  if(stopButton)stopButton.disabled=!voiceGuideActive;
}
function stopVoiceGuide(){
  voiceGuideActive=false;voiceGuideRun++;
  if(voiceGuideTimer!==null){window.clearTimeout(voiceGuideTimer);voiceGuideTimer=null;}
  if(currentVoiceRecognition){
    const recognition=currentVoiceRecognition;currentVoiceRecognition=null;
    recognition.onresult=null;recognition.onerror=null;recognition.onend=null;
    try{recognition.abort();}catch(error){if(error.name!=="InvalidStateError")throw error;}
  }
  speechPromptId++;
  if("speechSynthesis" in window)window.speechSynthesis.cancel();
  updateVoiceGuideButtons();
  const status=document.getElementById("voiceStatus"),locale=document.getElementById("voiceLanguage").value;
  if(status)status.textContent=locale==="ta-IN"?"குரல் வழிகாட்டல் நிறுத்தப்பட்டது. பதிவு செய்யப்பட்ட பதில்கள் உள்ளன; தொடர வேண்டுமெனில் மீண்டும் தொடங்கவும்.":"Voice guide stopped. Any answers already captured are kept. Start it again when you’re ready.";
}
function findSpeechVoice(locale){
  if(!("speechSynthesis" in window))return null;
  const language=locale.split("-")[0].toLowerCase(),voices=window.speechSynthesis.getVoices();
  return voices.find(item=>item.lang.toLowerCase()===locale.toLowerCase())||voices.find(item=>item.lang.toLowerCase().startsWith(language+"-"))||null;
}
function updateVoiceLanguageStatus(){
  const locale=document.getElementById("voiceLanguage").value,status=document.getElementById("voiceStatus");
  if(locale==="ta-IN"&&!findSpeechVoice(locale)){
    status.textContent="இந்தச் சாதனத்தில் தமிழ் பேச்சுக் குரல் இல்லை. குரல் வழிகாட்டலுக்கு Tamil text-to-speech குரலை நிறுவவும்; இல்லையெனில் திரையில் உள்ள தமிழ் வழிமுறைகளைப் பின்பற்றவும்.";
  }else if(locale==="ta-IN"){
    status.textContent="தமிழ் தேர்ந்தெடுக்கப்பட்டது. புலத்தைத் தொடவும் அல்லது சொடுக்கவும்; அதன் வழிமுறை குரலில் கேட்கும்.";
  }else status.textContent="English selected. Focus a field to hear its spoken prompt, or use Start voice guide to dictate answers.";
}
function speakPrompt(text,locale,onEnd){
  const status=document.getElementById("voiceStatus");
  if(!("speechSynthesis" in window)||typeof SpeechSynthesisUtterance==="undefined"){
    if(status)status.textContent=locale==="ta-IN"?"இந்த உலாவியில் குரல் வழிகாட்டல் இல்லை. திரையில் உள்ள தமிழ் வழிமுறையைப் பின்பற்றி புலங்களை நிரப்பவும்.":"Spoken prompts are unavailable in this browser. You can still read and fill every field manually.";
    return false;
  }
  const promptId=++speechPromptId;
  window.speechSynthesis.cancel();
  const voice=findSpeechVoice(locale);
  if(locale==="ta-IN"&&!voice){
    if(status)status.textContent="இந்தச் சாதனத்தில் தமிழ் பேச்சுக் குரல் இல்லை. தமிழ்க் குரலை நிறுவவும்; இல்லையெனில் கையால் நிரப்பலாம். கேள்வி: "+text;
    return false;
  }
  const utterance=new SpeechSynthesisUtterance(text);utterance.lang=locale;utterance.voice=voice;
  utterance.onerror=()=>{
    if(promptId!==speechPromptId)return;
    if(status)status.textContent=locale==="ta-IN"?"தமிழ் ஒலி இயங்கவில்லை. தமிழ்க் குரல் உள்ள சாதனத்தைப் பயன்படுத்தவும் அல்லது கையால் நிரப்பவும்.":"Speech playback failed. You can still use the manual fields.";
    if(onEnd)onEnd();
  };
  utterance.onend=()=>{if(promptId===speechPromptId&&onEnd)onEnd();};
  window.speechSynthesis.speak(utterance);
  if(status)status.textContent=locale==="ta-IN"?"தமிழ் குரல் வழிகாட்டல்: "+text:"Voice prompt: "+text;
  return true;
}
function announceFieldPrompt(field){
  if(!field||!field.form||field.form.id!=="applicationForm")return;
  if(voiceGuideActive)return;
  const prompt=fieldPrompts[field.id||field.name];
  if(!prompt)return;
  const now=Date.now();
  if(lastPromptField===field&&now-lastPromptTime<700)return;
  lastPromptField=field;lastPromptTime=now;
  const locale=document.getElementById("voiceLanguage").value;
  speakPrompt(locale==="ta-IN"?prompt.ta:prompt.en,locale);
}
function startVoiceGuide(){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const status=document.getElementById("voiceStatus");
  if(!Recognition){status.textContent=document.getElementById("voiceLanguage").value==="ta-IN"?"இந்த உலாவியில் தமிழ் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை. புலங்களை கையால் நிரப்பவும்.":"Speech recognition is not supported in this browser. Please fill the fields manually.";return;}
  if(voiceGuideActive)return;
  voiceGuideActive=true;voiceGuideRun++;voiceQuestionIndex=0;updateVoiceGuideButtons();
  askVoiceQuestion(Recognition,voiceGuideRun);
}
function askVoiceQuestion(Recognition,runId){
  if(!voiceGuideActive||runId!==voiceGuideRun)return;
  if(voiceQuestionIndex>=voiceQuestions.length){
    const status=document.getElementById("voiceStatus");
    status.textContent=document.getElementById("voiceLanguage").value==="ta-IN"?"குரல் பதில்கள் பதிவு செய்யப்பட்டன. ஒவ்வொரு புலத்தையும் சரிபார்க்கவும்; இருப்பிடத்தைத் தேர்ந்தெடுத்து, தேவையானால் புகைப்படத்தை இணைக்கவும். சமர்ப்பிப்பதற்கு முன் அனைத்தையும் மீண்டும் சரிபார்க்கவும்.":"Voice answers captured. Check every field, select the location and attach a photo manually if needed, then review before submitting.";
    voiceGuideActive=false;updateVoiceGuideButtons();
    return;
  }
  const item=voiceQuestions[voiceQuestionIndex],status=document.getElementById("voiceStatus");
  const locale=document.getElementById("voiceLanguage").value;
  const prompt=locale==="ta-IN"?item.promptTa:item.prompt;
  const recognize=promptVoiceMissing=>{
    if(!voiceGuideActive||runId!==voiceGuideRun)return;
    const recognition=new Recognition();
    let resultReceived=false;
    currentVoiceRecognition=recognition;
    recognition.lang=locale;recognition.interimResults=false;recognition.maxAlternatives=1;
    status.textContent=locale==="ta-IN"?(promptVoiceMissing?"தமிழ் பேச்சுக் குரல் இல்லை. கேள்வியைப் படித்து பதிலளிக்கவும். கேட்கிறது: ":"கேட்கிறது: ")+prompt:"Listening: "+prompt;
    recognition.onresult=event=>{
      if(!voiceGuideActive||runId!==voiceGuideRun)return;
      resultReceived=true;
      const transcript=event.results[0][0].transcript.trim();
      const field=document.getElementById(item.id);
      let captured=true;
      if(item.id==="tree_count"){
        const digit=transcript.match(/\d+/),words={"one":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,"nine":9,"ten":10,"ஒன்று":1,"ஒரு":1,"இரண்டு":2,"மூன்று":3,"நான்கு":4,"ஐந்து":5,"ஆறு":6,"ஏழு":7,"எட்டு":8,"ஒன்பது":9,"பத்து":10};
        const parsed=digit?Number(digit[0]):Object.keys(words).find(word=>transcript.toLowerCase().includes(word));
        const count=typeof parsed==="number"?parsed:words[parsed];
        if(count&&count<=100)field.value=count;
        else{captured=false;status.textContent=locale==="ta-IN"?"எண்ணைத் தெளிவாக அறிய முடியவில்லை. மரங்களின் எண்ணிக்கையை கையால் உள்ளிடவும்.":"Could not confidently recognize a number from “"+transcript+"”. Enter the tree count manually.";}
      }else{
        field.value=transcript;
        if(["state","district","locality"].includes(item.id))field.dispatchEvent(new Event("input",{bubbles:true}));
      }
      if(captured)status.textContent=locale==="ta-IN"?"பதிவு செய்யப்பட்டது: “"+transcript+"”. சரிபார்த்து தேவையான திருத்தங்களைச் செய்யவும்.":"Captured: “"+transcript+"”. Please check and correct it if needed.";
      voiceQuestionIndex++;
      voiceGuideTimer=window.setTimeout(()=>{voiceGuideTimer=null;askVoiceQuestion(Recognition,runId);},900);
    };
    recognition.onerror=event=>{
      if(!voiceGuideActive||runId!==voiceGuideRun)return;
      currentVoiceRecognition=null;voiceGuideActive=false;updateVoiceGuideButtons();
      status.textContent=locale==="ta-IN"?"தமிழ் குரல் உள்ளீடு நிறுத்தப்பட்டது ("+event.error+"). புலங்களைத் திருத்தி, கையால் நிரப்பலாம்.":"Voice input stopped ("+event.error+"). You can edit the fields manually.";
    };
    recognition.onend=()=>{
      if(currentVoiceRecognition===recognition)currentVoiceRecognition=null;
      if(voiceGuideActive&&runId===voiceGuideRun&&!resultReceived){
        voiceGuideActive=false;updateVoiceGuideButtons();
        status.textContent=locale==="ta-IN"?"குரல் பதில் கிடைக்கவில்லை. மீண்டும் தொடங்கவும் அல்லது புலத்தை கையால் நிரப்பவும்.":"No voice response was captured. Start again or fill the fields manually.";
      }
    };
    try{recognition.start();}catch(error){currentVoiceRecognition=null;voiceGuideActive=false;updateVoiceGuideButtons();status.textContent="Could not start voice input. Please fill the fields manually.";}
  };
  const spoken=speakPrompt(prompt,locale,()=>recognize(false));
  if(!spoken)recognize(locale==="ta-IN");
}
function escapeReviewText(value){return value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
function invalidateApplicationReview(){
  const panel=document.getElementById("reviewPanel"),confirmation=document.getElementById("confirmApplication"),submitButton=document.getElementById("submitApplication");
  if(panel)panel.hidden=true;
  if(confirmation)confirmation.checked=false;
  if(submitButton)submitButton.disabled=true;
}
function reviewApplication(){
  const form=document.getElementById("applicationForm");
  if(!form.reportValidity())return;
  if(!document.getElementById("lat").value||!document.getElementById("lng").value){
    const status=document.getElementById("gisStatus");
    status.textContent="Find the area or click the map to set the tree pin before reviewing your application.";
    document.getElementById("applyMap").scrollIntoView({behavior:"smooth",block:"center"});
    return;
  }
  const panel=document.getElementById("reviewPanel"),summary=document.getElementById("reviewSummary");
  const labels=[["Tree species",document.getElementById("species").value],["Number of trees",document.getElementById("tree_count").value],["Reason",document.getElementById("reason").value],["State",document.getElementById("state").value],["District",document.getElementById("district").value],["Area / locality",document.getElementById("locality").value],["Location pin","Confirmed on the map"]];
  const photo=document.getElementById("photo").files[0];
  if(photo)labels.push(["Attachment",photo.name]);
  summary.innerHTML="<dl class=\"review-list\">"+labels.map(([label,value])=>"<dt>"+label+"</dt><dd>"+escapeReviewText(value)+"</dd>").join("")+"</dl>";
  panel.hidden=false;document.getElementById("confirmApplication").checked=false;document.getElementById("submitApplication").disabled=true;
  panel.scrollIntoView({behavior:"smooth",block:"center"});
  const locale=document.getElementById("voiceLanguage").value;
  const spoken=locale==="ta-IN"?`உங்கள் விண்ணப்பத்தைச் சரிபார்க்கவும். மர வகை: ${labels[0][1]}. மரங்களின் எண்ணிக்கை: ${labels[1][1]}. காரணம்: ${labels[2][1]}. இருப்பிடம்: ${labels[3][1]}. சமர்ப்பிப்பதற்கு முன் கீழே உறுதிப்படுத்தவும்.`:"Please check your application. "+labels.map(([label,value])=>label+": "+value).join(". ")+". Confirm below before submission.";
  speakPrompt(spoken,locale);
}
