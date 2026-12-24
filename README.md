# VANA tree-permission prototype

Set a secret `VANA_SECRET` environment variable, run `pip install -r requirements.txt`, then `python app.py`; open http://127.0.0.1:5000.

For a disposable local demo database, set `VANA_CREATE_DEMO_USERS=1` before the first run to add:
- Citizen: `citizen / citizen123`
- Officer: `officer / officer123`

Do not enable demo accounts in a public or production deployment. Run focused workflow tests with `python -m unittest discover -s tests -v`.

The prototype has one site with citizen and officer portals; citizen self-registration; authority-provisioned officer accounts; street-map and satellite layer options centered on the selected application coordinates; field-focus voice prompts and a guided application flow with start/stop controls in English and Tamil; a location picker, device geolocation, and exact latitude/longitude entry; a review-and-confirm step; optional helper attribution; application detail and ID-based status tracking; officer review/status updates and decisions with reasons; per-tree coordinates checked server-side against the officer-entered radius; and an audit history.

Important limitations: no official government application-zone, protected-area, forest-boundary, or buffer GIS dataset is connected. The app displays no artificial eligibility or restriction polygons; eligibility is unknown until jurisdiction-specific authoritative data and rules are configured. Application markers and officer-entered radii describe application records, not government forest boundaries. Satellite basemaps are periodically updated imagery, not live video; image dates vary by area. Location checks are not AI or legal decisions. An authorized officer always makes the final decision. Tamil speech playback requires a Tamil text-to-speech voice installed in the user's browser/device; speech recognition also varies by browser and language. Users can always read prompts, type, correct voice results, choose a map location, and review before submission. Applicants can optionally capture a still tree photo with their device camera or attach an image/document for officer review; camera access starts only after the user clicks, and no live video is transmitted. The local webcam preview on the officer dashboard is only for that device and cannot monitor a remote forest. Remote camera feeds, SMS sending, and QR scanning require external services/hardware and are not connected. The demo credentials and development secret are not suitable for production. Before deployment, configure secure credentials, verified official accounts, applicable GIS/legal data, notification services, secure camera infrastructure, and production security controls.


## GIS feature
- Public and citizen maps now show only the base map and the user's selected pin; eligibility is explicitly reported as unknown because official government GIS layers are not connected.
- Officer portal includes a larger GIS dashboard with layer toggles, status filters, application-site markers, officer-entered application radii, numbered approved-tree markers, and a legend. The application radii are not forest boundaries.
- Street maps are the default for labeled location context; satellite imagery remains available as an optional layer. Application pins display their stored latitude/longitude, and officers can open the review record from each map marker.
- Officer approval requires individual tree IDs and GPS coordinates, one tree per line.
- Each tree coordinate is checked against the approved site radius using geographic distance.
- Application detail map displays an officer-approved application radius as a green circle and individual approved tree markers; the radius is not a government forest boundary or eligibility determination.
- Citizens enter state, district, and locality, then explicitly request an approximate OpenStreetMap Nominatim lookup, use device location, click the map, or enter exact latitude/longitude. Approximate search results must be refined to the exact tree point and explicitly confirmed; the address and confirmed map pin are retained for officer review.
- Geocoding is cached and throttled to no more than one uncached request per second through the shared app database. The default Nominatim endpoint and identifying user agent can be changed with `VANA_GEOCODER_URL` and `VANA_GEOCODER_USER_AGENT`. Use the public Nominatim service only for moderate, user-triggered lookups and follow its current usage policy.
- Official application zones, protected/restricted areas, forest boundaries, and buffer zones must come from verified government sources for the selected jurisdiction. Do not substitute generated or illustrative polygons.

## Public website, account, and support experience
- The public landing page explains VANA, its services, process, limitations, and FAQs. Public application-ID status lookup does not require an account; detailed application records remain role-restricted.
- Officers can move an application through Submitted, Under review, More information required, and a final Approved or Rejected decision. The officer queue puts waiting and active applications first; citizens can see status changes and timestamps by application ID without exposing private officer remarks.
- Citizens can register, update their profile, change their password after verifying the current password, search/filter their application history, and send feedback or complaints to the officer portal. Officers can search/filter applications and respond to support messages; replies appear in the citizen's support history.
- Password visibility controls and form-draft recovery on validation errors are available. Browsers do not restore file-picker selections, so an attachment must be selected again after a validation error.
- Password recovery by email/SMS, external email/SMS notifications, account deletion, and live remote camera feeds are not connected. The prototype does not promise a support response time.
- `VANA_SECRET` is required at startup; use a randomly generated secret and never commit it. Set `VANA_COOKIE_SECURE=1` behind HTTPS and leave `VANA_DEBUG` unset. If HTTPS terminates at exactly one trusted reverse proxy, set `VANA_TRUST_PROXY=1` so Flask can recognize the forwarded HTTPS scheme and apply secure cookies/HSTS. Do not enable this unless the proxy removes untrusted forwarded headers and is the only proxy hop. Configure HTTPS certificates, a production WSGI server, official GIS/legal data, verified officer accounts, and operational data-retention/privacy policies before public launch.
