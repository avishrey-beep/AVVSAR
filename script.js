/* =========================================================
   GMAIL OTP LOGIN & GOOGLE OAUTH NOTIFICATION RELAY
   Default: 6-digit OTP sent to the user's real @gmail.com inbox via
   Google Apps Script Web App (google-apps-script/Code.gs).
   Optional: 1-click Google Identity Services OAuth when a Client ID exists.
   ========================================================= */
const LOGIN_KEY = "avsar_user";
const GOOGLE_CLIENT_ID_KEY = "avsar_google_client_id";
const GOOGLE_MAILER_URL_KEY = "avsar_google_mailer_url";

const loginScreen = document.getElementById("loginScreen");
const loginError = document.getElementById("loginError");
const navUser = document.getElementById("navUser");
const navAvatar = document.getElementById("navAvatar");
const navAvatarBadge = document.getElementById("navAvatarBadge");
const navAuthPill = document.getElementById("navAuthPill");
const authEmailBanner = document.getElementById("authEmailBanner");
const logoutBtn = document.getElementById("logoutBtn");
const guestBtn = document.getElementById("guestBtn");

const gmailEmailForm = document.getElementById("gmailEmailForm");
const gmailNameInput = document.getElementById("gmailNameInput");
const gmailAddressInput = document.getElementById("gmailAddressInput");
const sendGmailOtpBtn = document.getElementById("sendGmailOtpBtn");
const gmailOtpForm = document.getElementById("gmailOtpForm");
const gmailOtpTarget = document.getElementById("gmailOtpTarget");
const gmailOtpInput = document.getElementById("gmailOtpInput");
const verifyGmailOtpBtn = document.getElementById("verifyGmailOtpBtn");
const gmailResendBtn = document.getElementById("gmailResendBtn");
const gmailChangeEmailBtn = document.getElementById("gmailChangeEmailBtn");

const googleOAuthSection = document.getElementById("googleOAuthSection");
const googleGisButton = document.getElementById("googleGisButton");
const googleLoginBtn = document.getElementById("googleLoginBtn");
const googleStatusBadge = document.getElementById("googleStatusBadge");
const googleAuthStatus = document.getElementById("googleAuthStatus");
const googleSetupNotice = document.getElementById("googleSetupNotice");
const googleConfigTrigger = document.getElementById("googleConfigTrigger");
const inlineSetupTrigger = document.getElementById("inlineSetupTrigger");
const googleConfigModal = document.getElementById("googleConfigModal");
const googleModalClose = document.getElementById("googleModalClose");
const googleOriginHint = document.getElementById("googleOriginHint");
const googleClientIdInput = document.getElementById("googleClientIdInput");
const googleMailerUrlInput = document.getElementById("googleMailerUrlInput");
const saveGoogleConfigBtn = document.getElementById("saveGoogleConfigBtn");
const clearGoogleConfigBtn = document.getElementById("clearGoogleConfigBtn");
const googleConfigMsg = document.getElementById("googleConfigMsg");
const googleMetaSnippetWrap = document.getElementById("googleMetaSnippetWrap");
const googleMetaSnippet = document.getElementById("googleMetaSnippet");

let pendingGmailEmail = "";
let pendingGmailName = "";
let resendCooldownTimer = null;

function isValidGmailAddress(email){
  return typeof email === "string" && /^[^\s@]+@(gmail\.com|googlemail\.com)$/i.test(email.trim());
}

function isValidOtpCode(code){
  return typeof code === "string" && /^\d{6}$/.test(code.trim());
}

function isValidGoogleClientId(id){
  return typeof id === "string" && /^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/i.test(id.trim());
}

function isValidAppsScriptUrl(url){
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  return /^https:\/\/script\.google(usercontent)?\.com\/macros\/s\/[a-zA-Z0-9_-]+\/exec$/i.test(trimmed);
}

function getGoogleClientId(){
  if (typeof window !== "undefined" && isValidGoogleClientId(window.AVSAR_GOOGLE_CLIENT_ID)){
    return window.AVSAR_GOOGLE_CLIENT_ID.trim();
  }
  if (typeof document !== "undefined"){
    const meta = document.querySelector('meta[name="google-signin-client_id"]');
    if (meta && isValidGoogleClientId(meta.content)){
      return meta.content.trim();
    }
  }
  try {
    const stored = localStorage.getItem(GOOGLE_CLIENT_ID_KEY) || "";
    if (isValidGoogleClientId(stored)) return stored.trim();
  } catch (e) { /* storage unavailable */ }
  return "";
}

function getMailerUrl(){
  if (typeof window !== "undefined" && isValidAppsScriptUrl(window.AVSAR_MAILER_URL)){
    return window.AVSAR_MAILER_URL.trim();
  }
  if (typeof document !== "undefined"){
    const meta = document.querySelector('meta[name="avsar-login-mailer-url"]');
    if (meta && isValidAppsScriptUrl(meta.content)){
      return meta.content.trim();
    }
  }
  try {
    const stored = localStorage.getItem(GOOGLE_MAILER_URL_KEY) || "";
    if (isValidAppsScriptUrl(stored)) return stored.trim();
  } catch (e) { /* storage unavailable */ }
  return "";
}

function decodeGoogleJwtPayload(token, expectedClientId){
  if (typeof token !== "string") throw new Error("Missing Google credential token.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid Google ID token format.");
  const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  let jsonStr;
  if (typeof TextDecoder !== "undefined"){
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    jsonStr = new TextDecoder("utf-8").decode(bytes);
  } else {
    jsonStr = decodeURIComponent(escape(binary));
  }
  const payload = JSON.parse(jsonStr);
  const validIss = payload.iss === "accounts.google.com" || payload.iss === "https://accounts.google.com";
  if (!validIss) throw new Error("Untrusted Google token issuer.");
  if (payload.exp && Number(payload.exp) <= Math.floor(Date.now() / 1000)){
    throw new Error("Google sign-in token expired.");
  }
  if (expectedClientId && payload.aud && payload.aud !== expectedClientId){
    throw new Error("Google token audience mismatch.");
  }
  if (!payload.email) throw new Error("Google account email missing.");
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  if (!emailVerified){
    throw new Error("Please use a verified Google email address.");
  }
  return {
    name: payload.name || payload.given_name || payload.email.split("@")[0],
    email: payload.email,
    picture: payload.picture || "",
    sub: payload.sub || "",
    emailVerified: true
  };
}

function isValidGoogleSession(user){
  if (!user || typeof user.email !== "string") return false;
  if (user.authProvider === "google" && user.authMode === "oauth"){
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) && user.emailVerified !== false;
  }
  if (user.authProvider === "gmail" && user.authMode === "gmail-otp"){
    return isValidGmailAddress(user.email) && user.emailVerified === true;
  }
  return false;
}

function isGuestSession(user){
  return Boolean(user && user.authProvider === "guest" && user.authMode === "guest");
}

function isAllowedSession(user){
  return isValidGoogleSession(user) || isGuestSession(user);
}

function setAuthStatus(message){
  if (!googleAuthStatus) return;
  if (!message){
    googleAuthStatus.textContent = "";
    googleAuthStatus.hidden = true;
  } else {
    googleAuthStatus.textContent = message;
    googleAuthStatus.hidden = false;
  }
}

function setLoginError(message){
  if (!loginError) return;
  if (!message){
    loginError.textContent = "";
    loginError.hidden = true;
  } else {
    loginError.textContent = message;
    loginError.hidden = false;
  }
}

function clearResendCooldown(){
  if (resendCooldownTimer){
    clearInterval(resendCooldownTimer);
    resendCooldownTimer = null;
  }
  if (gmailResendBtn){
    gmailResendBtn.disabled = false;
    gmailResendBtn.textContent = "Resend Code";
  }
}

function startResendCooldown(seconds){
  clearResendCooldown();
  if (!gmailResendBtn) return;
  let remaining = Math.max(1, Number(seconds) || 30);
  gmailResendBtn.disabled = true;
  gmailResendBtn.textContent = `Resend Code (${remaining}s)`;
  resendCooldownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0){
      clearResendCooldown();
    } else if (gmailResendBtn){
      gmailResendBtn.textContent = `Resend Code (${remaining}s)`;
    }
  }, 1000);
}

function showGmailEmailStep(){
  clearResendCooldown();
  pendingGmailEmail = "";
  pendingGmailName = "";
  if (gmailOtpInput) gmailOtpInput.value = "";
  if (gmailOtpForm) gmailOtpForm.hidden = true;
  if (gmailEmailForm) gmailEmailForm.hidden = false;
  setLoginError("");
  setAuthStatus("");
}

function showGmailOtpStep(email){
  if (gmailOtpTarget) gmailOtpTarget.textContent = email;
  if (gmailEmailForm) gmailEmailForm.hidden = true;
  if (gmailOtpForm) gmailOtpForm.hidden = false;
  if (gmailOtpInput){
    gmailOtpInput.value = "";
    gmailOtpInput.focus();
  }
}

function updateEmailBanner(user, emailDelivery){
  if (!authEmailBanner) return;
  if (!user || !user.email){
    authEmailBanner.hidden = true;
    authEmailBanner.textContent = "";
    return;
  }
  if (emailDelivery && emailDelivery.mode === "gmail-otp"){
    authEmailBanner.textContent = `Verified via Gmail (${user.email}) · Sign-in code was delivered to your Gmail inbox.`;
    authEmailBanner.classList.remove("is-warn");
    authEmailBanner.hidden = false;
  } else if (emailDelivery && emailDelivery.sent){
    authEmailBanner.textContent = `Signed in via Google (${user.email}) · Login confirmation email sent to your Gmail.`;
    authEmailBanner.classList.remove("is-warn");
    authEmailBanner.hidden = false;
  } else if (emailDelivery && emailDelivery.reason === "not_configured"){
    authEmailBanner.textContent = `Signed in via Google (${user.email}) · Add your Apps Script Web App URL in Connect Gmail Relay to email login alerts.`;
    authEmailBanner.classList.add("is-warn");
    authEmailBanner.hidden = false;
  } else if (emailDelivery && emailDelivery.reason === "error"){
    authEmailBanner.textContent = `Signed in via Google (${user.email}) · Gmail login alert could not be delivered right now.`;
    authEmailBanner.classList.add("is-warn");
    authEmailBanner.hidden = false;
  } else {
    authEmailBanner.textContent = `Signed in via Gmail (${user.email})`;
    authEmailBanner.classList.remove("is-warn");
    authEmailBanner.hidden = false;
  }
}

function showApp(user, emailDelivery){
  if (!isAllowedSession(user)) return;
  if (typeof document !== "undefined" && document.body){
    document.body.classList.add("logged-in");
    document.body.classList.remove("pre-login");
  }
  const isGuest = isGuestSession(user);
  if (navUser){
    navUser.textContent = isGuest ? "Guest" : (user.name ? `Hi, ${user.name.split(" ")[0]}` : user.email);
  }
  if (navAuthPill){
    navAuthPill.textContent = isGuest
      ? "Guest Mode"
      : (user.authMode === "gmail-otp" ? "Gmail Verified" : "Google Verified");
    navAuthPill.hidden = false;
  }
  if (navAvatar && navAvatarBadge){
    if (!isGuest && user.picture){
      navAvatar.src = user.picture;
      navAvatar.alt = user.name || "Google profile";
      navAvatar.hidden = false;
      navAvatarBadge.hidden = true;
      navAvatar.onerror = () => {
        navAvatar.hidden = true;
        navAvatarBadge.textContent = (user.name || user.email || "G").trim().charAt(0).toUpperCase();
        navAvatarBadge.hidden = false;
      };
    } else {
      navAvatar.hidden = true;
      navAvatarBadge.textContent = isGuest ? "G" : (user.name || user.email || "G").trim().charAt(0).toUpperCase();
      navAvatarBadge.hidden = false;
    }
  }
  if (isGuest && authEmailBanner){
    authEmailBanner.textContent = "Browsing in Guest Mode · Click Log out anytime to verify with Gmail.";
    authEmailBanner.classList.add("is-warn");
    authEmailBanner.hidden = false;
  } else if (emailDelivery){
    updateEmailBanner(user, emailDelivery);
  } else if (authEmailBanner){
    authEmailBanner.hidden = true;
    authEmailBanner.textContent = "";
  }
}

function logIn(user, emailDelivery){
  if (!isAllowedSession(user)){
    setLoginError("Please complete Gmail or Google verification first.");
    return;
  }
  try { localStorage.setItem(LOGIN_KEY, JSON.stringify(user)); } catch (e) { /* storage unavailable */ }
  showApp(user, emailDelivery);
}

function logOut(){
  try { localStorage.removeItem(LOGIN_KEY); } catch (e) { /* ignore */ }
  try {
    if (typeof window !== "undefined" && window.google?.accounts?.id){
      window.google.accounts.id.disableAutoSelect();
    }
  } catch (e) { /* ignore */ }
  if (typeof document !== "undefined" && document.body){
    document.body.classList.remove("logged-in");
    document.body.classList.add("pre-login");
  }
  showGmailEmailStep();
  if (authEmailBanner){
    authEmailBanner.hidden = true;
    authEmailBanner.textContent = "";
  }
  if (navAvatar) navAvatar.hidden = true;
  if (navAvatarBadge) navAvatarBadge.hidden = true;
  if (navAuthPill) navAuthPill.hidden = true;
  initGoogleIdentityServices();
}

async function postToMailerRelay(payload){
  const mailerUrl = getMailerUrl();
  if (!mailerUrl){
    return {
      ok: false,
      reason: "not_configured",
      error: 'Gmail OTP relay is not connected yet. Click "Connect Gmail Relay" to paste your Apps Script /exec URL.'
    };
  }
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    const res = await fetch(mailerUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      redirect: "follow",
      signal: controller ? controller.signal : undefined,
      body: JSON.stringify(payload)
    });
    if (!res.ok) return { ok: false, reason: "error", error: "Gmail relay server returned HTTP " + res.status + "." };
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, reason: "error", error: "Invalid response from Gmail relay." };
    return data;
  } catch (e) {
    return { ok: false, reason: "error", error: "Could not reach Gmail relay. Please try again." };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function requestGmailOtp(rawEmail, rawName){
  const email = String(rawEmail || "").trim().toLowerCase();
  const name = String(rawName || "").trim();
  if (!isValidGmailAddress(email)){
    return { ok: false, error: "Please enter a valid Gmail address ending in @gmail.com." };
  }
  return postToMailerRelay({
    action: "request_otp",
    email: email,
    name: name,
    origin: typeof window !== "undefined" ? window.location.origin : ""
  });
}

async function verifyGmailOtp(rawEmail, rawOtp){
  const email = String(rawEmail || "").trim().toLowerCase();
  const otp = String(rawOtp || "").replace(/\s+/g, "").trim();
  if (!isValidGmailAddress(email)){
    return { ok: false, error: "Missing valid Gmail address." };
  }
  if (!isValidOtpCode(otp)){
    return { ok: false, error: "Enter the 6-digit verification code sent to your Gmail." };
  }
  const data = await postToMailerRelay({
    action: "verify_otp",
    email: email,
    otp: otp
  });
  if (!data.ok) return data;
  const user = data.user && isValidGoogleSession(data.user)
    ? data.user
    : {
        name: pendingGmailName || email.split("@")[0],
        email: email,
        authProvider: "gmail",
        authMode: "gmail-otp",
        emailVerified: true
      };
  if (!isValidGoogleSession(user)){
    return { ok: false, error: "Verified Gmail session could not be created." };
  }
  return { ok: true, user: user };
}

async function sendLoginNotificationEmail(authTokens){
  const mailerUrl = getMailerUrl();
  if (!mailerUrl){
    return { sent: false, reason: "not_configured" };
  }
  const data = await postToMailerRelay({
    idToken: authTokens.idToken || "",
    accessToken: authTokens.accessToken || "",
    origin: typeof window !== "undefined" ? window.location.origin : "",
    loginTime: new Date().toISOString()
  });
  if (!data || data.ok === false){
    return { sent: false, reason: "error", detail: data?.error };
  }
  return { sent: true, sentTo: data?.sentTo || "" };
}

async function handleGoogleCredentialResponse(response){
  try {
    setLoginError("");
    setAuthStatus("Verifying Google account & sending login email…");
    const profile = decodeGoogleJwtPayload(response?.credential, getGoogleClientId());
    const user = {
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
      authProvider: "google",
      authMode: "oauth",
      googleSub: profile.sub,
      emailVerified: true
    };
    const delivery = await sendLoginNotificationEmail({ idToken: response.credential });
    setAuthStatus("");
    closeGoogleModal();
    logIn(user, delivery);
  } catch (err) {
    setAuthStatus("");
    setLoginError(err.message || "Google sign-in could not be verified.");
  }
}

function triggerGoogleOAuthTokenFlow(clientId){
  if (typeof window === "undefined" || !window.google?.accounts?.oauth2) return false;
  try {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      prompt: "select_account",
      callback: async (tokenResponse) => {
        if (!tokenResponse || tokenResponse.error || !tokenResponse.access_token){
          setAuthStatus("");
          setLoginError("Google sign-in was cancelled or denied.");
          return;
        }
        try {
          setLoginError("");
          setAuthStatus("Loading Google profile & sending login email…");
          const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
          });
          if (!res.ok) throw new Error("Could not load Google profile.");
          const profile = await res.json();
          const emailVerified = profile.email_verified === true || profile.email_verified === "true";
          if (!profile.email || !emailVerified){
            throw new Error("Please choose a verified Google account.");
          }
          const user = {
            name: profile.name || profile.given_name || profile.email.split("@")[0],
            email: profile.email,
            picture: profile.picture || "",
            authProvider: "google",
            authMode: "oauth",
            googleSub: profile.sub || "",
            emailVerified: true
          };
          const delivery = await sendLoginNotificationEmail({ accessToken: tokenResponse.access_token });
          setAuthStatus("");
          closeGoogleModal();
          logIn(user, delivery);
        } catch (e) {
          setAuthStatus("");
          setLoginError(e.message || "Failed to verify Google account.");
        }
      }
    });
    client.requestAccessToken();
    return true;
  } catch (e) {
    return false;
  }
}

function renderMetaSnippet(clientId, mailerUrl){
  if (!googleMetaSnippetWrap || !googleMetaSnippet) return;
  if (!clientId && !mailerUrl){
    googleMetaSnippetWrap.hidden = true;
    return;
  }
  googleMetaSnippetWrap.hidden = false;
  const lines = [];
  if (mailerUrl) lines.push(`<meta name="avsar-login-mailer-url" content="${mailerUrl}">`);
  if (clientId) lines.push(`<meta name="google-signin-client_id" content="${clientId}">`);
  googleMetaSnippet.textContent = lines.join("\n");
}

function openGoogleModal(){
  if (!googleConfigModal) return;
  if (googleOriginHint && typeof window !== "undefined"){
    const origin = window.location.origin && window.location.origin !== "null" ? window.location.origin : "https://avishrey-beep.github.io";
    googleOriginHint.textContent = origin;
  }
  const clientId = getGoogleClientId();
  const mailerUrl = getMailerUrl();
  if (googleClientIdInput) googleClientIdInput.value = clientId;
  if (googleMailerUrlInput) googleMailerUrlInput.value = mailerUrl;
  renderMetaSnippet(clientId, mailerUrl);
  if (googleConfigMsg) googleConfigMsg.hidden = true;
  googleConfigModal.classList.add("open");
  googleConfigModal.setAttribute("aria-hidden", "false");
  googleMailerUrlInput?.focus();
}

function closeGoogleModal(){
  if (!googleConfigModal) return;
  googleConfigModal.classList.remove("open");
  googleConfigModal.setAttribute("aria-hidden", "true");
}

function initGoogleIdentityServices(){
  const clientId = getGoogleClientId();
  const mailerUrl = getMailerUrl();
  const gisLoaded = typeof window !== "undefined" && !!window.google?.accounts?.id;

  if (googleSetupNotice){
    googleSetupNotice.hidden = Boolean(mailerUrl);
  }

  if (googleStatusBadge){
    if (mailerUrl && clientId && gisLoaded){
      googleStatusBadge.textContent = "Gmail OTP + OAuth Active";
      googleStatusBadge.classList.add("is-live");
    } else if (mailerUrl){
      googleStatusBadge.textContent = "Gmail OTP Active";
      googleStatusBadge.classList.add("is-live");
    } else if (clientId && gisLoaded){
      googleStatusBadge.textContent = "Google OAuth Active";
      googleStatusBadge.classList.add("is-live");
    } else {
      googleStatusBadge.textContent = "Gmail Relay Needed";
      googleStatusBadge.classList.remove("is-live");
    }
  }

  if (googleOAuthSection){
    googleOAuthSection.hidden = !clientId;
  }

  if (clientId && gisLoaded && googleGisButton){
    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true
      });
      googleGisButton.innerHTML = "";
      window.google.accounts.id.renderButton(googleGisButton, {
        theme: "outline",
        size: "large",
        type: "standard",
        text: "signin_with",
        shape: "rectangular",
        width: 344
      });
      googleGisButton.hidden = false;
      if (googleLoginBtn) googleLoginBtn.hidden = true;
      return;
    } catch (e) {
      // Fall back to custom Sign in with Google button if GIS render fails
    }
  }

  if (googleGisButton) googleGisButton.hidden = true;
  if (googleLoginBtn) googleLoginBtn.hidden = !clientId;
}

if (typeof window !== "undefined"){
  window.onGoogleLibraryLoad = () => initGoogleIdentityServices();
}

/* restore existing verified Gmail/Google or Guest session on load */
(function restoreSession(){
  try {
    const saved = JSON.parse(localStorage.getItem(LOGIN_KEY) || "null");
    if (saved && isAllowedSession(saved)){
      showApp(saved);
    } else if (saved){
      localStorage.removeItem(LOGIN_KEY);
    }
  } catch (e) { /* corrupted or unavailable storage */ }
  initGoogleIdentityServices();
})();

if (gmailEmailForm){
  gmailEmailForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setLoginError("");
    const email = (gmailAddressInput?.value || "").trim().toLowerCase();
    const name = (gmailNameInput?.value || "").trim();
    if (!isValidGmailAddress(email)){
      setLoginError("Please enter a valid Gmail address ending in @gmail.com.");
      gmailAddressInput?.focus();
      return;
    }
    if (sendGmailOtpBtn) sendGmailOtpBtn.disabled = true;
    setAuthStatus(`Sending 6-digit login code to ${email}…`);
    const result = await requestGmailOtp(email, name);
    if (sendGmailOtpBtn) sendGmailOtpBtn.disabled = false;
    setAuthStatus("");
    if (!result.ok){
      setLoginError(result.error || "Could not send verification code to your Gmail.");
      if (result.reason === "not_configured" && googleSetupNotice){
        googleSetupNotice.hidden = false;
      }
      return;
    }
    pendingGmailEmail = result.email || email;
    pendingGmailName = name;
    showGmailOtpStep(pendingGmailEmail);
    startResendCooldown(result.cooldownSeconds || 30);
    setAuthStatus(`Code sent to ${pendingGmailEmail}. Check your Gmail inbox.`);
  });
}

if (gmailOtpInput){
  gmailOtpInput.addEventListener("input", () => {
    gmailOtpInput.value = gmailOtpInput.value.replace(/\D/g, "").slice(0, 6);
  });
}

if (gmailOtpForm){
  gmailOtpForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setLoginError("");
    const email = pendingGmailEmail || (gmailAddressInput?.value || "").trim().toLowerCase();
    const code = (gmailOtpInput?.value || "").trim();
    if (!isValidOtpCode(code)){
      setLoginError("Enter the 6-digit verification code sent to your Gmail.");
      gmailOtpInput?.focus();
      return;
    }
    if (verifyGmailOtpBtn) verifyGmailOtpBtn.disabled = true;
    setAuthStatus("Verifying code…");
    const result = await verifyGmailOtp(email, code);
    if (verifyGmailOtpBtn) verifyGmailOtpBtn.disabled = false;
    setAuthStatus("");
    if (!result.ok){
      setLoginError(result.error || "Verification code did not match.");
      return;
    }
    clearResendCooldown();
    closeGoogleModal();
    logIn(result.user, { sent: true, mode: "gmail-otp", sentTo: result.user.email });
  });
}

if (gmailResendBtn){
  gmailResendBtn.addEventListener("click", async () => {
    if (gmailResendBtn.disabled) return;
    const email = pendingGmailEmail || (gmailAddressInput?.value || "").trim().toLowerCase();
    const name = pendingGmailName || (gmailNameInput?.value || "").trim();
    setLoginError("");
    setAuthStatus(`Resending 6-digit code to ${email}…`);
    const result = await requestGmailOtp(email, name);
    setAuthStatus("");
    if (!result.ok){
      setLoginError(result.error || "Could not resend verification code.");
      return;
    }
    startResendCooldown(result.cooldownSeconds || 30);
    setAuthStatus(`Fresh code sent to ${email}. Check your Gmail inbox.`);
  });
}

if (gmailChangeEmailBtn){
  gmailChangeEmailBtn.addEventListener("click", () => {
    showGmailEmailStep();
    gmailAddressInput?.focus();
  });
}

if (googleLoginBtn){
  googleLoginBtn.addEventListener("click", () => {
    setLoginError("");
    const clientId = getGoogleClientId();
    if (!clientId){
      openGoogleModal();
      return;
    }
    if (!triggerGoogleOAuthTokenFlow(clientId)){
      setLoginError("Google Sign-In library is still loading or blocked. Please allow accounts.google.com and try again.");
    }
  });
}

if (googleConfigTrigger){
  googleConfigTrigger.addEventListener("click", () => openGoogleModal());
}
if (inlineSetupTrigger){
  inlineSetupTrigger.addEventListener("click", () => openGoogleModal());
}

if (googleModalClose){
  googleModalClose.addEventListener("click", closeGoogleModal);
}

if (googleConfigModal){
  googleConfigModal.addEventListener("click", (e) => {
    if (e.target === googleConfigModal) closeGoogleModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && googleConfigModal.classList.contains("open")){
      closeGoogleModal();
    }
  });
}

if (saveGoogleConfigBtn){
  saveGoogleConfigBtn.addEventListener("click", () => {
    const rawMailerUrl = (googleMailerUrlInput?.value || "").trim();
    const rawClientId = (googleClientIdInput?.value || "").trim();

    if (!rawMailerUrl && !rawClientId){
      if (googleConfigMsg){
        googleConfigMsg.textContent = "Paste your Google Apps Script /exec Web App URL to enable Gmail login codes.";
        googleConfigMsg.classList.add("is-error");
        googleConfigMsg.hidden = false;
      }
      return;
    }
    if (rawMailerUrl && !isValidAppsScriptUrl(rawMailerUrl)){
      if (googleConfigMsg){
        googleConfigMsg.textContent = "Mailer URL must be a valid Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec)";
        googleConfigMsg.classList.add("is-error");
        googleConfigMsg.hidden = false;
      }
      return;
    }
    if (rawClientId && !isValidGoogleClientId(rawClientId)){
      if (googleConfigMsg){
        googleConfigMsg.textContent = "Optional Google OAuth Client ID must end in .apps.googleusercontent.com";
        googleConfigMsg.classList.add("is-error");
        googleConfigMsg.hidden = false;
      }
      return;
    }

    try {
      if (rawMailerUrl) localStorage.setItem(GOOGLE_MAILER_URL_KEY, rawMailerUrl);
      else localStorage.removeItem(GOOGLE_MAILER_URL_KEY);
      if (rawClientId) localStorage.setItem(GOOGLE_CLIENT_ID_KEY, rawClientId);
      else localStorage.removeItem(GOOGLE_CLIENT_ID_KEY);
    } catch (e) { /* ignore */ }

    initGoogleIdentityServices();
    renderMetaSnippet(rawClientId, rawMailerUrl);
    if (googleConfigMsg){
      googleConfigMsg.textContent = rawMailerUrl
        ? "Gmail OTP Relay activated! Close this dialog and enter any @gmail.com address to log in."
        : "Google OAuth activated! Add an Apps Script /exec URL whenever you want Gmail OTP & login alerts.";
      googleConfigMsg.classList.remove("is-error");
      googleConfigMsg.hidden = false;
    }
  });
}

if (clearGoogleConfigBtn){
  clearGoogleConfigBtn.addEventListener("click", () => {
    try {
      localStorage.removeItem(GOOGLE_CLIENT_ID_KEY);
      localStorage.removeItem(GOOGLE_MAILER_URL_KEY);
    } catch (e) { /* ignore */ }
    if (googleClientIdInput) googleClientIdInput.value = "";
    if (googleMailerUrlInput) googleMailerUrlInput.value = "";
    renderMetaSnippet("", "");
    initGoogleIdentityServices();
    if (googleConfigMsg){
      googleConfigMsg.textContent = "Cleared saved local Gmail relay and OAuth config.";
      googleConfigMsg.classList.remove("is-error");
      googleConfigMsg.hidden = false;
    }
  });
}

if (guestBtn){
  guestBtn.addEventListener("click", () => {
    setLoginError("");
    setAuthStatus("");
    clearResendCooldown();
    closeGoogleModal();
    logIn({
      name: "Guest Student",
      email: "",
      authProvider: "guest",
      authMode: "guest",
      emailVerified: false
    });
    if (typeof window !== "undefined" && typeof window.scrollTo === "function"){
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  });
}

if (logoutBtn){
  logoutBtn.addEventListener("click", logOut);
}

/* =========================================================
   AVSAR — sample scholarship dataset (illustrative, for demo)
   ========================================================= */
const SCHOLARSHIPS = [
  {
    id: "nsp-pre-matric-sc",
    name: "Pre-Matric Scholarship for SC Students",
    provider: "Ministry of Social Justice & Empowerment (National Scholarship Portal)",
    type: "need",
    levels: ["class10"],
    categories: ["sc"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "₹3,500 – ₹7,000 / year",
    deadline: "31 Oct",
    documents: ["Caste certificate", "Income certificate", "Previous year marksheet", "Bank passbook copy", "Aadhaar card"],
    steps: [
      "Register on the National Scholarship Portal (scholarships.gov.in)",
      "Fill the pre-matric SC application and upload documents",
      "Get the form verified by your school",
      "Track status on the portal until disbursal"
    ]
  },
  {
    id: "nsp-post-matric-st",
    name: "Post-Matric Scholarship for ST Students",
    provider: "Ministry of Tribal Affairs (National Scholarship Portal)",
    type: "need",
    levels: ["class12", "ug", "pg", "diploma"],
    categories: ["st"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "Tuition fee + maintenance allowance",
    deadline: "30 Nov",
    documents: ["Tribe certificate", "Income certificate", "Bonafide certificate from institute", "Fee receipt", "Bank passbook copy"],
    steps: [
      "Register as a fresh applicant on the NSP",
      "Select 'Post-Matric ST Scholarship' scheme",
      "Upload institute-verified documents",
      "Institute verifies, then district & state approve"
    ]
  },
  {
    id: "ews-central-sector",
    name: "Central Sector Scheme for EWS Students",
    provider: "Department of Higher Education",
    type: "both",
    levels: ["ug"],
    categories: ["ews", "general"],
    minScore: 80,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "₹10,000 / year",
    deadline: "15 Oct",
    documents: ["Class 12 marksheet", "EWS/income certificate", "College admission proof", "Bank passbook copy"],
    steps: [
      "Confirm you scored 80%+ in Class 12 boards",
      "Apply through NSP under Central Sector Scheme",
      "Attach EWS or income certificate",
      "Renew every year by maintaining 50%+ in college"
    ]
  },
  {
    id: "obc-post-matric",
    name: "Post-Matric Scholarship for OBC Students",
    provider: "Ministry of Social Justice & Empowerment",
    type: "need",
    levels: ["class12", "ug", "pg"],
    categories: ["obc"],
    minScore: 0,
    maxIncome: 150000,
    gender: "any",
    states: "all",
    amount: "Course fee + monthly allowance",
    deadline: "20 Nov",
    documents: ["OBC-NCL certificate", "Income certificate (current year)", "Institute bonafide letter", "Bank passbook copy"],
    steps: [
      "Get an updated OBC non-creamy-layer certificate",
      "Apply on NSP under state OBC scheme",
      "Institute verifies enrolment and fee structure",
      "Scholarship disbursed directly to bank account"
    ]
  },
  {
    id: "minority-merit-cum-means",
    name: "Merit-cum-Means Scholarship for Minorities",
    provider: "Ministry of Minority Affairs",
    type: "both",
    levels: ["ug", "pg"],
    categories: ["minority"],
    minScore: 50,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "Up to ₹20,000 / year",
    deadline: "30 Nov",
    documents: ["Minority community certificate", "Income certificate", "Previous exam marksheet", "Course fee structure"],
    steps: [
      "Check your community is listed as a notified minority",
      "Register on NSP and select the scheme",
      "Upload marksheet and income proof",
      "Institute + district nodal officer verify the form"
    ]
  },
  {
    id: "pragati-girls-technical",
    name: "AICTE Pragati Scholarship for Girl Students",
    provider: "All India Council for Technical Education",
    type: "need",
    levels: ["ug", "diploma"],
    categories: ["general", "obc", "sc", "st", "ews", "minority"],
    minScore: 0,
    maxIncome: 800000,
    gender: "girl",
    states: "all",
    amount: "₹50,000 / year",
    deadline: "31 Dec",
    documents: ["Admission proof in AICTE-approved college", "Income certificate", "Aadhaar card", "Bank passbook copy"],
    steps: [
      "Confirm your college is AICTE-approved",
      "Apply via AICTE's Pragati portal",
      "Only one girl child per family among two siblings is eligible",
      "Renewal depends on passing without a backlog"
    ]
  },
  {
    id: "inspire-scheme",
    name: "INSPIRE Scholarship for Higher Education",
    provider: "Department of Science & Technology",
    type: "merit",
    levels: ["ug"],
    categories: ["general", "obc", "sc", "st", "ews", "minority"],
    minScore: 85,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹80,000 / year",
    deadline: "15 Sep",
    documents: ["Class 12 marksheet (top 1% or 85%+)", "Admission proof in a natural/basic science course", "Bank passbook copy"],
    steps: [
      "Check you're in the top 1% of your board or scored 85%+",
      "Enrol in a B.Sc / integrated M.Sc science course",
      "Register on the INSPIRE portal (online-inspire.gov.in)",
      "Maintain performance for yearly renewal"
    ]
  },
  {
    id: "state-topper-up",
    name: "Uttar Pradesh Board Topper Scholarship",
    provider: "UP State Government",
    type: "merit",
    levels: ["class12"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 90,
    maxIncome: null,
    gender: "any",
    states: ["Uttar Pradesh"],
    amount: "₹25,000 one-time",
    deadline: "5 Sep",
    documents: ["Board marksheet", "Domicile certificate", "Bank passbook copy"],
    steps: [
      "Confirm your board result places you in the top rank list",
      "Apply through the UP scholarship portal",
      "Submit domicile and marksheet",
      "Verification at district education office"
    ]
  },
  {
    id: "maharashtra-ews-fee",
    name: "Maharashtra EBC Fee Waiver Scheme",
    provider: "Government of Maharashtra",
    type: "need",
    levels: ["ug", "diploma"],
    categories: ["ews", "general"],
    minScore: 0,
    maxIncome: 800000,
    gender: "any",
    states: ["Maharashtra"],
    amount: "Up to 50% tuition fee waived",
    deadline: "Rolling, before semester fee due date",
    documents: ["Income certificate", "Domicile certificate", "College fee receipt"],
    steps: [
      "Check the fee waiver is offered by your college",
      "Apply through the Maharashtra scholarship portal (MahaDBT)",
      "Upload income and domicile proof",
      "College adjusts the waiver directly in your fee"
    ]
  },
  {
    id: "kvpy-fellowship",
    name: "KVPY-style Research Fellowship (Basic Sciences)",
    provider: "Indian Institute of Science",
    type: "merit",
    levels: ["ug", "pg"],
    categories: ["general", "obc", "sc", "st", "ews", "minority"],
    minScore: 75,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹5,000 – ₹7,000 / month + contingency grant",
    deadline: "1 Sep",
    documents: ["Marksheet", "Aptitude test score", "Interview call letter"],
    steps: [
      "Appear for the national aptitude test",
      "Clear the interview round",
      "Enrol in a basic science undergraduate course",
      "Fellowship disbursed monthly during the course"
    ]
  },
  {
    id: "dhfl-need-based-ug",
    name: "Need-Based UG Scholarship (Private Trust)",
    provider: "Independent Education Trust",
    type: "need",
    levels: ["ug"],
    categories: ["general", "obc", "sc", "st", "ews", "minority"],
    minScore: 60,
    maxIncome: 300000,
    gender: "any",
    states: "all",
    amount: "₹40,000 / year",
    deadline: "1 Oct",
    documents: ["Income certificate", "Marksheet", "Letter of recommendation", "Bank passbook copy"],
    steps: [
      "Write a short statement of financial need",
      "Get one letter of recommendation from a teacher",
      "Submit application through the trust's online form",
      "Shortlisted students attend a brief telephonic interview"
    ]
  },
  {
    id: "girl-child-diploma",
    name: "Girl Child Diploma Scholarship",
    provider: "State Directorate of Technical Education",
    type: "need",
    levels: ["diploma"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 0,
    maxIncome: 200000,
    gender: "girl",
    states: "all",
    amount: "₹15,000 / year",
    deadline: "20 Oct",
    documents: ["Income certificate", "Admission proof", "Aadhaar card"],
    steps: [
      "Confirm enrolment in a government polytechnic",
      "Apply on the state technical education portal",
      "Upload income and admission proof",
      "Verification by polytechnic principal"
    ]
  },
  {
    id: "phd-jrf-ugc",
    name: "UGC Junior Research Fellowship",
    provider: "University Grants Commission",
    type: "merit",
    levels: ["phd"],
    categories: ["general", "obc", "sc", "st", "ews", "minority"],
    minScore: 55,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹37,000 / month + HRA",
    deadline: "As per NTA-UGC NET cycle",
    documents: ["NET/JRF scorecard", "PhD provisional admission letter", "Bank passbook copy"],
    steps: [
      "Clear UGC-NET with JRF tag",
      "Secure provisional PhD admission within 2 years",
      "Register your fellowship with the host university",
      "Fellowship paid monthly through the university"
    ]
  },
  {
    id: "pm-usp-higher-ed",
    name: "PM-USP Central Sector Scheme for College & University Students",
    provider: "Department of Higher Education (Ministry of Education)",
    type: "merit",
    levels: ["ug", "pg"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 80,
    maxIncome: 450000,
    gender: "any",
    states: "all",
    amount: "₹12,000 – ₹20,000 / year",
    deadline: "15 Jan",
    documents: ["Class 12 board marksheet", "Income certificate", "Institute bonafide certificate", "Bank passbook copy", "Aadhaar card"],
    steps: [
      "Verify top-20th percentile board cutoff eligibility",
      "Register on National Scholarship Portal (scholarships.gov.in)",
      "Submit online verification form to college nodal officer",
      "State board & Ministry verify before DBT disbursal"
    ]
  },
  {
    id: "dbt-jrf-biotech",
    name: "DBT-JRF Fellowship in Biotechnology & Life Sciences",
    provider: "Department of Biotechnology (Govt. of India)",
    type: "merit",
    levels: ["phd"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹37,000 / month + HRA",
    deadline: "28 Feb",
    documents: ["Master degree certificate", "BET examination scorecard", "Category certificate", "Provisional PhD enrollment letter"],
    steps: [
      "Qualify the Biotechnology Eligibility Test (BET)",
      "Obtain DBT-JRF award letter",
      "Join PhD program in an accredited institution",
      "Activate monthly DBT research stipend"
    ]
  }
  ,
  {
    id: "pm-yasasvi-scheme",
    name: "PM Young Achievers Scholarship Award Scheme (PM-YASASVI)",
    provider: "Ministry of Social Justice and Empowerment (MSJE)",
    type: "need",
    levels: ["class10", "class12"],
    categories: ["obc", "ebc", "nomadic"],
    minScore: 60,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "₹75,000 – ₹1,25,000 / year",
    deadline: "15 Dec",
    documents: ["Previous year marksheet", "OBC/EBC caste certificate", "Family income certificate", "Aadhaar card", "Bank passbook"],
    steps: [
      "Register through the National Scholarship Portal (scholarships.gov.in)",
      "Select PM-YASASVI Top-Class / Pre-Matric school scheme",
      "Upload attested school bonafide and income proof",
      "Verification by Institute Nodal Officer and District Officer"
    ]
  }
  ,
  {
    id: "aicte-saksham-pwd",
    name: "AICTE Saksham Scholarship for Specially-Abled Students",
    provider: "All India Council for Technical Education (AICTE)",
    type: "need",
    levels: ["ug", "pg", "diploma"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 0,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "Rs. 50,000 / year",
    deadline: "30 Nov",
    documents: ["Disability certificate (40%+)", "AADHAR card", "Income certificate", "Previous year marksheet", "Institute bonafide certificate"],
    steps: [
      "Register on the AICTE Scholarship portal (aicte-india.org)",
      "Upload valid disability certificate from competent authority",
      "Complete AICTE Saksham application and submit",
      "Track verification status via AICTE Student Scholarship Dashboard"
    ]
  }
  ,
  {
    id: "nsp-minority-postmatric",
    name: "Post-Matric Scholarship for Minority Students",
    provider: "Ministry of Minority Affairs (National Scholarship Portal)",
    type: "need",
    levels: ["class12", "ug", "pg", "diploma"],
    categories: ["minority"],
    minScore: 50,
    maxIncome: 200000,
    gender: "any",
    states: "all",
    amount: "Maintenance allowance + course fees",
    deadline: "31 Oct",
    documents: ["Minority community certificate", "Income certificate", "Previous year marksheet", "Fee receipt from institution", "Aadhaar card"],
    steps: [
      "Register on National Scholarship Portal (scholarships.gov.in)",
      "Select Post-Matric Scholarship for Minority Scheme",
      "Upload minority community and income certificate",
      "Submit and track via NSP Student Dashboard"
    ]
  }
  ,
  {
    id: "begum-hazrat-mahal",
    name: "Begum Hazrat Mahal National Scholarship for Minority Girls",
    provider: "Maulana Azad Education Foundation (Ministry of Minority Affairs)",
    type: "need",
    levels: ["class10", "class12"],
    categories: ["minority"],
    minScore: 50,
    maxIncome: 200000,
    gender: "female",
    states: "all",
    amount: "Rs. 5,000 – Rs. 6,000 / year",
    deadline: "30 Sep",
    documents: ["Minority community certificate", "Income certificate", "Marksheet (Class 9/11)", "School bonafide", "Bank passbook"],
    steps: [
      "Apply via National Scholarship Portal (scholarships.gov.in)",
      "Select Begum Hazrat Mahal National Scholarship",
      "Upload minority certificate verified by district minority officer",
      "Track status on NSP student dashboard"
    ]
  }
  ,
  {
    id: "ishan-uday-ner",
    name: "Ishan Uday Special Scholarship Scheme for North-East Region",
    provider: "University Grants Commission (UGC)",
    type: "need",
    levels: ["ug"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 60,
    maxIncome: 450000,
    gender: "any",
    states: ["AR", "AS", "MN", "ML", "MZ", "NL", "SK", "TR"],
    amount: "Rs. 54,000 / year (Day Scholar) or Rs. 1,00,000 / year (Hosteller)",
    deadline: "30 Sep",
    documents: ["State domicile certificate", "Income certificate", "Class 12 marksheet (60%+)", "Bank passbook", "Bonafide certificate from UGC-recognized institution"],
    steps: [
      "Apply at ugc.ac.in/ishan-uday during the annual cycle",
      "Upload Class 12 marksheet and state domicile proof",
      "Get verification from head of institution",
      "UGC disburses directly to bank account via DBT"
    ]
  }
  ,
  {
    id: "swami-vivekananda-wb",
    name: "Swami Vivekananda Merit-cum-Means Scholarship (West Bengal)",
    provider: "West Bengal Government (Higher Education Department)",
    type: "both",
    levels: ["ug", "pg"],
    categories: ["general", "obc", "sc", "st"],
    minScore: 75,
    maxIncome: 250000,
    gender: "any",
    states: ["WB"],
    amount: "Rs. 1,000 – Rs. 5,000 / month",
    deadline: "31 Oct",
    documents: ["WB domicile certificate", "Income certificate", "Previous marksheet (75%+)", "College bonafide", "Bank passbook (nationalized bank)"],
    steps: [
      "Apply at svmcm.wbhed.gov.in",
      "Fill merit-cum-means form with income and marksheet details",
      "Get institutional verification from college principal",
      "Track status and renewal on SVMCM portal"
    ]
  }
  ,
  {
    id: "mp-medhavi-scheme",
    name: "Mukhyamantri Medhavi Vidyarthi Yojana (Madhya Pradesh)",
    provider: "Madhya Pradesh Higher Education Department",
    type: "merit",
    levels: ["ug", "pg", "diploma"],
    categories: ["general", "obc", "sc", "st", "ews"],
    minScore: 70,
    maxIncome: 150000,
    gender: "any",
    states: ["MP"],
    amount: "Full tuition fee reimbursement",
    deadline: "30 Nov",
    documents: ["MP domicile certificate", "Class 12 marksheet (70%+ CBSE / 85%+ MP Board)", "Income certificate", "Bank passbook", "College fee receipt"],
    steps: [
      "Apply at scholarshipportal.mp.nic.in",
      "Select Medhavi Vidyarthi Yojana scheme",
      "Upload Class 12 marksheet and domicile proof",
      "College verifies and MP Govt reimburses tuition fee"
    ]
  }
  ,
  {
    id: "bihar-post-matric-bc-ebc",
    name: "Bihar Post-Matric Scholarship for BC & EBC Students",
    provider: "Bihar Backward Classes & Extremely Backward Classes Welfare Department",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["obc"],
    minScore: 0,
    maxIncome: 300000,
    gender: "any",
    states: ["BR"],
    amount: "Course fees reimbursement + monthly maintenance allowance",
    deadline: "30 Nov",
    documents: ["Bihar Residential Certificate","Caste Certificate (BC/EBC)","Income Certificate (revenue officer)","Fee structure receipt","College Bonafide Certificate"],
    steps: [
      "Register on Bihar Post Matric Scholarship Portal (pmsonline.bih.nic.in)",
      "Fill student profile with bank account details linked to Aadhaar",
      "Upload institutional bonafide and fee structure certificate",
      "District Welfare Officer verifies and releases DBT payment"
    ]
  }
  ,
  {
    id: "up-dashmottar-scholarship",
    name: "Uttar Pradesh Dashmottar Scholarship and Fee Reimbursement",
    provider: "Social Welfare Department, Government of Uttar Pradesh",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["general","obc","sc","st","minority"],
    minScore: 50,
    maxIncome: 250000,
    gender: "any",
    states: ["UP"],
    amount: "Full non-refundable tuition fee reimbursement + annual maintenance allowance",
    deadline: "10 Dec",
    documents: ["UP Domicile Certificate","Annual Income Certificate","Category/Caste Certificate","High school & Intermediate marksheets","Aadhaar authenticated bank passbook"],
    steps: [
      "Register on UP Scholarship Portal (scholarship.up.gov.in)",
      "Complete online registration and link DigiLocker certificate data",
      "Submit printout with self-attested documents to college scholarship desk",
      "Verify online status until District Social Welfare Officer sanction"
    ]
  }
  ,
  {
    id: "karnataka-vidyasiri-epass",
    name: "Karnataka Vidyasiri (ePASS) Food and Accommodation Scholarship",
    provider: "Backward Classes Welfare Department, Government of Karnataka",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["obc","sc","st"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: ["KA"],
    amount: "Rs. 1,500 / month hostel & food allowance (Rs. 15,000 / year)",
    deadline: "25 Dec",
    documents: ["Karnataka Domicile Proof","RD Number verified Income & Caste Certificate","Aadhaar Card","College Bonafide with student USN","Hostel distance verification declaration"],
    steps: [
      "Apply through State Scholarship Portal Karnataka (ssp.postmatric.karnataka.gov.in)",
      "Authenticate with student e-Attestation and Seva Sindhu certificates",
      "Institute Nodal Officer e-attests admission and attendance records",
      "Monthly stipend credited directly to bank account via DBT"
    ]
  }
  ,
  {
    id: "rajasthan-uttar-matric-scheme",
    name: "Rajasthan Uttar Matric Scholarship Scheme",
    provider: "Social Justice and Empowerment Department, Government of Rajasthan",
    type: "need",
    levels: ["class12","ug","pg","diploma"],
    categories: ["sc","st","obc","ews"],
    minScore: 50,
    maxIncome: 250000,
    gender: "any",
    states: ["RJ"],
    amount: "100% course tuition fees + monthly stipend",
    deadline: "31 Dec",
    documents: ["Jan Aadhaar Card","Rajasthan Mool Niwas Domicile Certificate","Valid Income Certificate","Previous educational marksheets","Fee receipt from university"],
    steps: [
      "Login using SSO ID on SSO Rajasthan Portal (sso.rajasthan.gov.in)",
      "Select SJMS Scholarship application module",
      "Fetch verified certificates automatically using Jan Aadhaar ID",
      "Institutional verification followed by Treasury sanction"
    ]
  }
  ,
  {
    id: "tn-uzhavar-pathukappu-scholarship",
    name: "Tamil Nadu Chief Minister Uzhavar Pathukappu Thittam Education Assistance",
    provider: "Revenue and Disaster Management Department, Government of Tamil Nadu",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["general","obc","sc","st"],
    minScore: 0,
    maxIncome: 120000,
    gender: "any",
    states: ["TN"],
    amount: "Rs. 2,000 – Rs. 6,000 / year based on course level",
    deadline: "15 Jan",
    documents: ["Farmers Social Security Scheme Member Card","Tamil Nadu Nativity Certificate","Bonafide Certificate from College","Aadhaar Card copy","Bank account passbook"],
    steps: [
      "Submit application at Taluk Special Tahsildar office or online e-Sevai portal",
      "Enclose Uzhavar Pathukappu Thittam registration passbook copy",
      "Attach Head of Institution bonafide certificate",
      "Direct bank credit by Social Security Scheme wing"
    ]
  }
  ,
  {
    id: "kerala-vidyakiranam-differently-abled",
    name: "Kerala Vidyakiranam Educational Assistance for Children of PWD Parents",
    provider: "Social Justice Department, Government of Kerala",
    type: "need",
    levels: ["class10","class12","ug","pg"],
    categories: ["general","obc","sc","st"],
    minScore: 0,
    maxIncome: 100000,
    gender: "any",
    states: ["KL"],
    amount: "Rs. 3,500 – Rs. 10,000 / year",
    deadline: "20 Jan",
    documents: ["Parent Disability Certificate (40%+)","BPL Ration Card or Revenue Income Certificate","Kerala Domicile Certificate","Study Certificate from school/college","Student Aadhaar linked bank passbook"],
    steps: [
      "Apply online through SUNEETHI portal (suneethi.sjd.kerala.gov.in)",
      "Upload parent Medical Board disability card and BPL certificate",
      "Submit printout with institution head sign to District Social Justice Officer",
      "Fund disbursement through e-Treasury DBT"
    ]
  }
  ,
  {
    id: "nmms-national-means-merit",
    name: "National Means-cum-Merit Scholarship (NMMSS)",
    provider: "Department of School Education and Literacy (Ministry of Education)",
    type: "both",
    levels: ["class10"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 55,
    maxIncome: 350000,
    gender: "any",
    states: "all",
    amount: "₹12,000 / year (₹1,000 / month)",
    deadline: "15 Dec",
    documents: ["Class 8 marksheet (55%+ marks)","Income certificate from revenue authority","Government school study certificate","Aadhaar linked bank passbook"],
    steps: [
      "Qualify state-level NMMS selection exam in Class 8",
      "Register on National Scholarship Portal under NMMSS scheme",
      "Get school verification from principal and district nodal officer",
      "Direct Benefit Transfer of ₹12,000 annually through Class 9 to 12"
    ]
  }
  ,
  {
    id: "top-class-sc-education",
    name: "Top Class Education Scheme for SC Students",
    provider: "Ministry of Social Justice and Empowerment (MSJE)",
    type: "need",
    levels: ["ug","pg"],
    categories: ["sc"],
    minScore: 0,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "Full tuition fee + ₹86,000 annual living expenses + ₹45,000 computer grant",
    deadline: "31 Dec",
    documents: ["SC Caste certificate","Family income certificate (<₹8 Lakh)","Admission letter to notified top-class institute (IIT/IIM/NIT/AIIMS)","Fee structure receipt"],
    steps: [
      "Secure admission in one of the 260+ notified premier institutes",
      "Apply through National Scholarship Portal (NSP)",
      "Institute Nodal Officer verifies admission and category credentials",
      "Full fee and maintenance allowance credited by Ministry"
    ]
  }
  ,
  {
    id: "top-class-st-education",
    name: "National Fellowship and Scholarship for Higher Education of ST Students",
    provider: "Ministry of Tribal Affairs (MoTA)",
    type: "need",
    levels: ["ug","pg","phd"],
    categories: ["st"],
    minScore: 0,
    maxIncome: 600000,
    gender: "any",
    states: "all",
    amount: "Full tuition fee reimbursement + ₹3,000/month living + ₹2,200 book grant",
    deadline: "31 Dec",
    documents: ["ST Tribe Certificate","Annual income certificate (<₹6 Lakh)","Admission offer from top-class institution","Student bank account passbook"],
    steps: [
      "Obtain admission into notified premier central/state universities",
      "Submit application on National Scholarship Portal",
      "Institute Nodal Officer completes electronic verification",
      "Disbursed directly into student account under MoTA Top Class scheme"
    ]
  }
  ,
  {
    id: "aicte-swanath-scheme",
    name: "AICTE Swanath Scholarship Scheme",
    provider: "All India Council for Technical Education (AICTE)",
    type: "need",
    levels: ["ug","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 0,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "₹50,000 / year for every year of study",
    deadline: "30 Nov",
    documents: ["Death certificate of parents (for orphans) or COVID death proof","Income certificate (<₹8 Lakh)","AICTE approved college bonafide","Marksheet of qualifying exam"],
    steps: [
      "Open for orphans, wards of parents who died of COVID-19, and wards of Armed Forces martyrs",
      "Apply on the National Scholarship Portal under AICTE Swanath scheme",
      "Submit valid documentary proof of orphan status or martyrdom certificate",
      "Annual grant of ₹50,000 credited via DBT"
    ]
  }
  ,
  {
    id: "reliance-foundation-ug-scholarship",
    name: "Reliance Foundation Undergraduate Scholarship",
    provider: "Reliance Foundation",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 1500000,
    gender: "any",
    states: "all",
    amount: "Up to ₹2,00,000 grant across full undergraduate degree",
    deadline: "15 Oct",
    documents: ["Class 12 marksheet (60%+ marks)","Household income certificate (<₹15 Lakh; preference <₹2.5 Lakh)","College enrollment verification","Aadhaar card"],
    steps: [
      "Complete online registration at scholarships.reliancefoundation.org",
      "Take online aptitude assessment (verbal, analytical, and numerical reasoning)",
      "Submit academic transcripts and income declaration",
      "5,000 meritorious scholars selected annually for financial support and mentorship"
    ]
  }
  ,
  {
    id: "hdfc-parivartan-ecss",
    name: "HDFC Bank Parivartan's ECSS Programme",
    provider: "HDFC Bank CSR",
    type: "need",
    levels: ["class10","class12","ug","pg","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 55,
    maxIncome: 600000,
    gender: "any",
    states: "all",
    amount: "Up to ₹75,000 / year (School: ₹35,000 | Higher Ed: ₹75,000)",
    deadline: "31 Dec",
    documents: ["Previous year academic marksheet (min 55% marks)","Government-issued identity proof (Aadhaar Card)","Current year admission proof (fee receipt/bonafide)","Family income certificate or crisis proof (job loss/medical emergency)","Bank account passbook"],
    steps: [
      "Register on HDFC Bank Parivartan scholarship portal",
      "Select scholarship category matching current course of study",
      "Fill educational background and upload verified income or crisis documents",
      "Shortlisted candidates undergo telephonic interview followed by DBT disbursement"
    ]
  }
  ,
  {
    id: "pmss-capf-assam-rifles",
    name: "Prime Minister's Scholarship Scheme for CAPF and Assam Rifles",
    provider: "Welfare and Rehabilitation Board (WARB), Ministry of Home Affairs",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹3,000/month for girls and ₹2,500/month for boys (₹30,000–₹36,000/year)",
    deadline: "31 Dec",
    documents: ["Discharge Certificate / Service Certificate of CAPF or Assam Rifles personnel","MEP / Gallantry award or martyrdom certificate (as applicable)","Class 12 / Diploma marksheet (minimum 60% marks)","College Bonafide Certificate and fee receipt","Aadhaar seeded bank account passbook"],
    steps: [
      "Register on National Scholarship Portal (scholarships.gov.in)",
      "Apply under Ministry of Home Affairs PMSS CAPF & AR scheme",
      "Upload WARB endorsement certificate and institutional bonafide",
      "Verification by Head of Institution followed by Ministry sanction for DBT"
    ]
  }
  ,
  {
    id: "odisha-post-matric-scholarship",
    name: "Odisha Post-Matric Scholarship Scheme for SC, ST, and SEBC Students",
    provider: "ST & SC Development, Minorities & Backward Classes Welfare Department, Government of Odisha",
    type: "need",
    levels: ["class12","ug","pg","diploma"],
    categories: ["sc","st","obc"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: ["OD"],
    amount: "100% compulsory non-refundable fees reimbursement + monthly maintenance allowance",
    deadline: "31 Jan",
    documents: ["Odisha Resident / Domicile Certificate","Valid Caste Certificate (SC/ST/SEBC/OBC)","Income Certificate from competent Revenue Authority (<₹2.5 Lakh)","Matriculation (10th) and Plus-Two (12th) certificates","Aadhaar authenticated student bank passbook"],
    steps: [
      "Register on Odisha State Scholarship Portal (scholarship.odisha.gov.in)",
      "Complete e-KYC authentication using student Aadhaar",
      "Provide academic course and institution details with bonafide certificate",
      "Scrutiny by District Welfare Officer (DWO) and direct DBT disbursement"
    ]
  }
  ,
  {
    id: "wb-aikyashree-scholarship",
    name: "West Bengal Aikyashree Minority Scholarship Scheme",
    provider: "West Bengal Minorities Development and Finance Corporation (WBMDFC)",
    type: "need",
    levels: ["class10","class12","ug","pg","diploma"],
    categories: ["minority"],
    minScore: 50,
    maxIncome: 250000,
    gender: "any",
    states: ["WB"],
    amount: "Up to ₹33,000 / year (hosteller & day scholar maintenance + course fee grant)",
    deadline: "15 Jan",
    documents: ["West Bengal Domicile Certificate","Income Certificate issued by Block Development Officer or Gazetted Officer","Minority Community Self-Declaration","Previous qualifying examination marksheet (min 50% marks)","Aadhaar linked bank account passbook"],
    steps: [
      "Apply through WBMDFC Aikyashree portal (wbmdfcscholarship.in)",
      "Fill student registration profile and course enrollment details",
      "Submit application printout and original copies to college nodal desk",
      "Institutional level verification followed by district clearance for DBT credit"
    ]
  }
  ,
  {
    id: "telangana-epass-postmatric",
    name: "Telangana ePASS Post-Matric Scholarship and Fee Reimbursement",
    provider: "Scheduled Caste Development Department, Government of Telangana",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["sc","st","obc","ews"],
    minScore: 0,
    maxIncome: 200000,
    gender: "any",
    states: ["TS"],
    amount: "Full Reimbursement of Tuition Fee (RTF) + Monthly Maintenance Fee (MTF)",
    deadline: "31 Jan",
    documents: ["MeeSeva Caste and Income Certificate","Telangana Nativity / Residential Proof","SSC Hall Ticket Number and Intermediate Marksheet","CET Allotment Order and College Bonafide","Aadhaar seeded bank passbook"],
    steps: [
      "Register on Telangana ePASS Portal (telanganaepass.cgg.gov.in)",
      "Complete Aadhaar biometric e-KYC and enter CET admission hall ticket",
      "Upload MeeSeva digital income and caste certificates",
      "Principal verification followed by Treasury sanction for RTF/MTF credit"
    ]
  }
  ,
  {
    id: "maharashtra-rajarshi-shahu-fee",
    name: "Maharashtra Rajarshi Chhatrapati Shahu Maharaj Fee Reimbursement Scheme",
    provider: "Directorate of Higher Education (DHE), Government of Maharashtra",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["general","ews"],
    minScore: 0,
    maxIncome: 800000,
    gender: "any",
    states: ["MH"],
    amount: "50% tuition fee and 50% exam fee reimbursement across higher education",
    deadline: "31 Jan",
    documents: ["Maharashtra Domicile Certificate","Tahsildar certified Annual Family Income Certificate (<₹8 Lakh)","CAP Admission Allotment Letter","Ration Card (up to first two children benefit)","Fee receipt of current academic year"],
    steps: [
      "Register on MahaDBT Portal (mahadbt.maharashtra.gov.in)",
      "Authenticate profile with Aadhaar and select Higher Education department",
      "Submit application under Rajarshi Chhatrapati Shahu Maharaj Scheme",
      "College scrutiny and Joint Director sanction for DBT fee reimbursement"
    ]
  }
  ,
  {
    id: "pmsss-jk-ladakh",
    name: "Prime Minister's Special Scholarship Scheme for J&K and Ladakh (PMSSS)",
    provider: "All India Council for Technical Education (AICTE)",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 50,
    maxIncome: 800000,
    gender: "any",
    states: ["JK","LA"],
    amount: "Full academic fee (up to ₹1.25L–₹4.0L) + ₹1,00,000/year maintenance allowance",
    deadline: "15 Dec",
    documents: ["Domicile Certificate of UT of J&K or UT of Ladakh","Family Income Certificate from Tehsildar (<₹8 Lakh)","Class 10 and Class 12 marksheets","Aadhaar Card","Certificate of disability or reserved category (if applicable)"],
    steps: [
      "Register on AICTE PMSSS portal (aicte-jk-scholarship-gov.in)",
      "Attend physical document verification at designated facilitation centers in J&K/Ladakh",
      "Participate in online centralized choice filling and seat allotment",
      "Seat allotment confirmation for direct DBT grant to student and college"
    ]
  }
  ,
  {
    id: "nec-merit-scholarship-ner",
    name: "North Eastern Council (NEC) Merit Scholarship for Professional Courses",
    provider: "Ministry of Development of North Eastern Region (MDoNER)",
    type: "merit",
    levels: ["ug","pg","phd","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 800000,
    gender: "any",
    states: ["AR","AS","MN","ML","MZ","NL","SK","TR"],
    amount: "₹20,000 to ₹30,000 / year (Diploma: ₹20k | UG: ₹22k | PG: ₹25k | PhD: ₹30k)",
    deadline: "31 Dec",
    documents: ["Permanent Resident Certificate (PRC) from designated authority in NE state","Qualifying examination marksheet (minimum 60% marks)","Family Income Certificate (<₹8.0 Lakh)","College bonafide and enrollment verification","Aadhaar seeded bank account passbook"],
    steps: [
      "Apply through National Scholarship Portal under NEC Schemes section",
      "Complete biometric authentication and upload verified domicile credentials",
      "Head of Institution verifies admission and minimum 60% academic score",
      "North Eastern Council Secretariat approves merit allowance via DBT"
    ]
  }
  ,
  {
    id: "ugc-national-pg-scholarship",
    name: "National Scholarship for Post Graduate Studies (NSPGS)",
    provider: "University Grants Commission (UGC) / Ministry of Education",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹15,000 / month for 10 months each year (₹1,50,000 / year for 2 years)",
    deadline: "31 Dec",
    documents: ["Undergraduate degree certificate and final transcript (min 60% marks)","Admission verification letter in regular full-time PG program","Aadhaar Card","Joint undertaking confirming no other government scholarship is drawn","College Bonafide Certificate"],
    steps: [
      "Apply online through National Scholarship Portal under UGC Schemes",
      "Enter postgraduate course registration and undergraduate GPA records",
      "Institute Nodal Officer verifies enrollment and admission legitimacy",
      "Monthly fellowship disbursed directly through Canara Bank UGC DBT portal"
    ]
  }
  ,
  {
    id: "tata-scholarship-cornell",
    name: "Tata Scholarship for Cornell University",
    provider: "Tata Education and Development Trust / Cornell University",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 2500000,
    gender: "any",
    states: "all",
    amount: "Full undergraduate tuition and living expenses (Full Ride for 4 years)",
    deadline: "01 Nov",
    documents: ["Proof of Indian citizenship and Indian secondary schooling","Cornell University undergraduate application (Common App)","College Scholarship Service (CSS) Profile for financial need assessment","Parent Income Tax returns, salary slips, and asset statements","Official high school transcripts and recommendation letters"],
    steps: [
      "Submit undergraduate application for admission to Cornell University via Common Application",
      "File College Scholarship Service (CSS) Profile indicating requirement for financial assistance",
      "Cornell University Financial Aid Office identifies eligible Indian admitted candidates",
      "Tata Scholarship endowment awards full financial need support for up to 8 semesters"
    ]
  }
  ,
  {
    id: "pmss-railways-scheme",
    name: "Prime Minister's Scholarship Scheme for Ministry of Railways",
    provider: "Ministry of Railways, Government of India",
    type: "merit",
    levels: ["ug","pg","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹3,000/month for girls and ₹2,500/month for boys (₹30,000–₹36,000/year)",
    deadline: "31 Dec",
    documents: ["Service certificate / PPO of railway employee (Grade pay up to Level 7)","Class 12 or Polytechnic Diploma marksheet (minimum 60% aggregate)","Bonafide certificate issued by registrar or dean of college","Aadhaar card linked with active bank savings account","Proof of admission under recognized technical/professional degree"],
    steps: [
      "Register on National Scholarship Portal (scholarships.gov.in) under Ministry of Railways section",
      "Enter parent railway employee service details and designated division / zonal headquarters",
      "Submit college admission fee receipt and head of institution verified bonafide certificate",
      "Zonal Railway nodal officer validates application followed by direct DBT credit to student"
    ]
  }
  ,
  {
    id: "chevening-uk-scholarship",
    name: "Chevening Scholarship for Post-Graduate Study in the UK",
    provider: "Foreign, Commonwealth & Development Office (UK Government)",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition fee coverage, monthly living stipend, return airfare, and visa fees (Full Ride)",
    deadline: "05 Nov",
    documents: ["Undergraduate degree certificate with strong academic track record","Minimum 2 years of verifiable work experience (2,800 hours)","Unconditional offer letter from at least one eligible UK master's course","Valid Indian passport","Two comprehensive professional / academic letters of recommendation"],
    steps: [
      "Submit online application through Chevening portal (chevening.org/apply)",
      "Select three eligible full-time master's degree courses at UK universities",
      "Draft and upload four structured essays on leadership, networking, studying in UK, and career goals",
      "Shortlisted candidates attend in-person interview at British High Commission followed by full scholarship award"
    ]
  }
  ,
  {
    id: "maharashtra-eklavya-scholarship",
    name: "Maharashtra Eklavya Scholarship for Post-Graduate Students",
    provider: "Directorate of Higher Education (DHE), Government of Maharashtra",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 75000,
    gender: "any",
    states: ["MH"],
    amount: "₹5,000 annual scholarship grant for post-graduate degree studies",
    deadline: "31 Jan",
    documents: ["Maharashtra State Domicile Certificate","Undergraduate degree final marksheet (min 60% in Arts/Commerce/Law, 70% in Science)","Tahsildar issued family income certificate (annual income ≤ ₹75,000)","Post-graduate admission bonafide certificate from recognized college/university in Maharashtra","Aadhaar seeded bank account passbook"],
    steps: [
      "Log in to MahaDBT portal (mahadbt.maharashtra.gov.in) and complete profile registration",
      "Select Directorate of Higher Education (DHE) schemes and choose Eklavya Scholarship",
      "Upload undergraduate transcripts, verified income certificate, and domicile certificate",
      "Institute principal verifies credentials and Joint Director sanctions direct bank transfer"
    ]
  }
  ,
  {
    id: "next-genius-ug-scholarship",
    name: "Next Genius Scholarship Program for Undergraduate Studies Abroad",
    provider: "The Next Genius Foundation",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition and partial scholarships up to $50,000/year across partner universities",
    deadline: "15 Oct",
    documents: ["Class 10, 11, and predicted Class 12 board marksheets","Valid Indian passport or proof of Indian nationality","Extracurricular leadership profile and portfolio","Letter of recommendation from high school principal or counselor","Financial aid profile for institutional partner consideration"],
    steps: [
      "Register on Next Genius portal (next-genius.com) and take online critical thinking assessment",
      "Complete advanced video profile and rank preferred partner universities in US and Europe",
      "Participate in weekend intensive selection interviews with university admission deans",
      "Selected scholars receive undergraduate tuition scholarship awards directly from partner colleges"
    ]
  }
  ,
  {
    id: "fulbright-nehru-masters-fellowship",
    name: "Fulbright-Nehru Master's Fellowships for Indian Citizens",
    provider: "United States-India Educational Foundation (USIEF)",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 65,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition coverage, living stipend, J-1 visa, health coverage, and round-trip airfare",
    deadline: "15 May",
    documents: ["Bachelor's degree transcript equivalent to US 4-year degree (minimum 55% aggregate)","Minimum 3 years of substantial full-time professional work experience","Statement of Purpose and personal study objectives essay","Three confidential letters of reference from professional / academic evaluators","Valid Indian passport"],
    steps: [
      "Submit online fellowship application via USIEF portal (usief.org.in)",
      "Upload detailed academic transcripts, work experience documentation, and study objective statement",
      "National screening committee shortlists candidates for comprehensive panel interview in New Delhi",
      "USIEF assists selected fellows with placement into top-tier accredited US master's programs"
    ]
  }
  ,
  {
    id: "mext-japan-government-scholarship",
    name: "Japanese Government (MEXT) Scholarship for Indian Students",
    provider: "Ministry of Education, Culture, Sports, Science and Technology (MEXT), Japan",
    type: "merit",
    levels: ["ug","pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 65,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% tuition waiver + monthly stipend (¥117,000–¥145,000) + roundtrip airfare",
    deadline: "25 May",
    documents: ["Certified academic transcripts and marksheets of all previous qualifications","Graduation certificate or degree diploma","Recommendation letter from the president, dean, or academic supervisor","Medical health examination certificate on prescribed MEXT format","Field of Study and Research Plan (for postgraduate and research applicants)"],
    steps: [
      "Download and complete prescribed MEXT application forms from the Embassy of Japan in India website",
      "Submit hard copy dossiers to the Ministry of Education (MoE) / Embassy of Japan within specified deadline",
      "Attend preliminary screening including written examinations (English, Japanese, Mathematics/Science)",
      "Shortlisted candidates undergo interview at Embassy of Japan in New Delhi followed by final MEXT selection"
    ]
  }
  ,
  {
    id: "erasmus-mundus-joint-masters",
    name: "Erasmus Mundus Joint Masters Scholarship (EMJM)",
    provider: "European Commission (European Union)",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 65,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition fee coverage + €1,400 / month living stipend + travel grant (Full Ride)",
    deadline: "15 Jan",
    documents: ["Bachelor's degree certificate and official academic transcripts with ECTS grading","Proof of English proficiency (IELTS, TOEFL, or official institutional medium of instruction certificate)","Detailed Curriculum Vitae (Europass format recommended)","Motivation letter explaining program choice and research interests","Two letters of academic or professional reference"],
    steps: [
      "Browse the Erasmus Mundus Joint Masters Catalogue on the European Commission portal and select program",
      "Submit online application directly to the university consortium coordinating the chosen EMJM program",
      "Undergo academic evaluation and online interview conducted by the joint selection board",
      "Awarded scholars receive full institutional funding and mobility grant across at least two European countries"
    ]
  }
  ,
  {
    id: "karnataka-ssp-postmatric",
    name: "Karnataka State Scholarship Portal (SSP) Post-Matric Scholarship",
    provider: "Social Welfare and Backward Classes Welfare Departments, Government of Karnataka",
    type: "need",
    levels: ["class12","ug","pg","diploma"],
    categories: ["sc","st","obc"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: ["KA"],
    amount: "100% tuition and laboratory fee reimbursement + monthly maintenance allowance",
    deadline: "15 Jan",
    documents: ["Karnataka Domicile Proof and Student Aadhaar Card","Revenue Department issued RD Number for Caste and Income Certificates (<₹2.5 Lakh)","College admission fee receipt and Bonafide Certificate with University Seat Number (USN)","Hostel stay certificate (for hosteller grant tier)","Aadhaar-seeded NPCI mapped savings bank account passbook"],
    steps: [
      "Create student account on Karnataka SSP portal (ssp.postmatric.karnataka.gov.in) using Aadhaar credentials",
      "Complete e-Attestation of academic documents and RD certificate numbers through Kutumba portal",
      "College Nodal Officer completes institutional scrutiny and attendance verification",
      "Taluk Welfare Officer sanctions fee reimbursement and maintenance grant directly through e-Kalyana DBT"
    ]
  }
  ,
  {
    id: "commonwealth-shared-scholarship",
    name: "Commonwealth Shared Scholarship for Master's Studies in the UK",
    provider: "Commonwealth Scholarship Commission (CSC) / UK Government",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full approved tuition fees, return airfare, and monthly living allowance (£1,347–£1,652/mo)",
    deadline: "12 Dec",
    documents: ["Undergraduate degree honors certificate (upper second class 2:1 equivalent or above)","Proof of Indian citizenship / permanent residency (Indian Passport)","Unconditional offer letter for an eligible development-focused course at a UK partner university","Personal development statement and development impact plan","Two references submitted online via the CSC electronic application system"],
    steps: [
      "Apply simultaneously for admission to an eligible master's program at a participating UK university",
      "Submit scholarship application via Commonwealth Scholarship Commission Electronic Application System (EAS)",
      "Participating UK university shortlists and nominates outstanding candidates to the CSC",
      "CSC selects final scholars who receive joint funding from UK Government and host university"
    ]
  }
  ,
  {
    id: "mpower-global-citizen-scholarship",
    name: "MPOWER Global Citizen Scholarship for International Students",
    provider: "MPOWER Financing",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Grants up to $10,000 (Grand prize: $10,000 | Honorable mentions: $2,000)",
    deadline: "31 Jan",
    documents: ["Proof of full-time enrollment or letter of acceptance at an MPOWER-supported US or Canadian university","Valid student visa (F-1 / Study Permit) or proof of legal status","Resume or CV detailing academic achievements, leadership, and community service","Competitive personal essay on global citizenship, professional vision, and community impact","Valid Indian passport"],
    steps: [
      "Verify that your university is an eligible MPOWER partner institution in the United States or Canada",
      "Complete online application form on the MPOWER Financing Global Citizen Scholarship portal",
      "Submit short essay reflecting on how your education will create positive global impact",
      "Selection committee evaluates applications and awards direct non-repayable grants to selected scholars"
    ]
  }
  ,
  {
    id: "turkiye-burslari-scholarship",
    name: "Türkiye Scholarships (Full-Time Undergraduate, Master's and PhD)",
    provider: "Presidency for Turks Abroad and Related Communities (Government of Türkiye)",
    type: "merit",
    levels: ["ug","pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full university tuition + free accommodation + monthly stipend + health insurance + flights",
    deadline: "20 Feb",
    documents: ["National ID / Passport","Academic diplomas and transcripts","Statement of purpose and research proposal","Letters of recommendation","Extracurricular certificates"],
    steps: [
      "Apply through Türkiye Bursları online application portal (turkiyeburslari.gov.tr)",
      "Select degree program and university preferences",
      "Shortlisted candidates undergo interview at Turkish Embassy/Consulate in India",
      "Includes 1-year Turkish language course and comprehensive university placement"
    ]
  }
  ,
  {
    id: "pearson-scholarship-utoronto",
    name: "Lester B. Pearson International Scholarship Program",
    provider: "University of Toronto (Canada)",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + books + incidental fees + 4-year full residence support",
    deadline: "15 Jan",
    documents: ["School nomination by secondary school principal/counselor","University of Toronto undergraduate application","Pearson scholarship online essay and video response","High school transcripts"],
    steps: [
      "Get nominated by your high school (each school can nominate one student)",
      "Apply for undergraduate admission to the University of Toronto by Nov 30",
      "Complete the personalized Pearson Scholarship online application by mid-January",
      "Awarded to 37 exceptional international students annually demonstrating leadership"
    ]
  }
  ,
  {
    id: "ubc-karen-mckellin-award",
    name: "Karen McKellin International Leader of Tomorrow Award",
    provider: "University of British Columbia (Canada)",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full demonstrated financial need (up to full tuition and living costs for 4 years)",
    deadline: "15 Nov",
    documents: ["UBC undergraduate application","Secondary school nomination form","Demonstrated financial need assessment form","Academic transcripts and reference letters"],
    steps: [
      "Submit undergraduate application to University of British Columbia by Nov 15",
      "Complete International Scholars Program (ISP) application and financial worksheet",
      "Demonstrate high academic achievement, leadership skills, and community service",
      "Renewable for up to four years of undergraduate study"
    ]
  }
  ,
  {
    id: "ucd-global-excellence-ireland",
    name: "UCD Global Excellence Scholarship (India & South Asia)",
    provider: "University College Dublin (Ireland)",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "50% or 100% full tuition waiver (up to €27,720 / year)",
    deadline: "28 Feb",
    documents: ["Offer letter of admission from UCD","Academic transcripts","Two reference letters","Personal statement answering Global Excellence scholarship prompt"],
    steps: [
      "Apply for eligible undergraduate or postgraduate course at University College Dublin",
      "Receive formal conditional or unconditional offer letter",
      "Submit Global Excellence Scholarship online application before February 28 deadline",
      "Selected Indian scholars receive full or 50% tuition reduction"
    ]
  }
  ,
  {
    id: "robertson-scholars-leadership",
    name: "Robertson Scholars Leadership Program",
    provider: "Duke University and UNC Chapel Hill",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + room + board + mandatory fees + 3 fully funded summer enrichment programs",
    deadline: "15 Nov",
    documents: ["Admission application to Duke or UNC","Robertson Scholars supplemental application","Two recommendation letters","Secondary school academic transcript"],
    steps: [
      "Apply for undergraduate admission to Duke University or UNC Chapel Hill",
      "Submit separate Robertson Scholars application by mid-November",
      "Shortlisted international candidates complete virtual finalist interviews",
      "Scholars attend both universities with dual campus privileges and summer funding"
    ]
  }
  ,
  {
    id: "morehead-cain-scholarship",
    name: "Morehead-Cain Scholarship Program",
    provider: "Morehead-Cain Foundation (UNC Chapel Hill)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full cost of attendance + 4-summer enrichment discovery fund + laptop grant",
    deadline: "15 Oct",
    documents: ["Early Action application to UNC Chapel Hill","Morehead-Cain nomination or independent application","Leadership profile and activities portfolio","School counselor endorsement"],
    steps: [
      "Apply to UNC Chapel Hill by Early Action (October 15)",
      "Submit Morehead-Cain application by October 1 deadline",
      "Participate in regional and final round selection interviews",
      "Four years of fully funded tuition, room, board, and global summer experiences"
    ]
  }
  ,
  {
    id: "wells-scholars-program-iu",
    name: "Wells Scholars Program at Indiana University Bloomington",
    provider: "Herman B Wells Center, Indiana University Bloomington",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + living stipend + summer grant ($60,000–$70,000 / year value for international students)",
    deadline: "01 Nov",
    documents: ["School nomination form (up to 2 nominees per secondary school)","IU Bloomington admissions application","Nomination essays and academic CV","Official school transcripts"],
    steps: [
      "Get nominated by your high school counselor by November 1",
      "Submit complete application for undergraduate admission to IU Bloomington",
      "Selected finalists participate in Wells Scholars Weekend interviews",
      "Covers four years of tuition, mandatory fees, and living costs"
    ]
  }
  ,
  {
    id: "regents-chancellor-scholarship-berkeley",
    name: "Regents' and Chancellor's Scholarship at UC Berkeley",
    provider: "University of California, Berkeley",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Merit honorarium + full demonstrated financial need support + guaranteed housing + priority enrollment",
    deadline: "30 Nov",
    documents: ["University of California application (submitted by Nov 30)","Academic transcripts and extracurricular portfolio","Scholarship interview invitation response"],
    steps: [
      "Submit regular UC application selecting UC Berkeley by November 30",
      "Top 1-2% of applicants receive priority invitation to interview in February",
      "Faculty interview committee evaluates academic leadership",
      "Includes faculty mentorship, research fellowship grant, and housing guarantee"
    ]
  }
  ,
  {
    id: "cornelius-vanderbilt-scholarship",
    name: "Cornelius Vanderbilt Scholarship Program",
    provider: "Vanderbilt University",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + summer stipend for one study abroad or research experience",
    deadline: "01 Dec",
    documents: ["Vanderbilt undergraduate admission application (Common App/Coalition)","Cornelius Vanderbilt scholarship online submission","Secondary school academic record","Letters of recommendation"],
    steps: [
      "Apply for admission to Vanderbilt University",
      "Access MyAppVU portal and complete Cornelius Vanderbilt application by Dec 1",
      "Submit response to the Cornelius Vanderbilt creative prompt",
      "Renewable for 4 years of undergraduate study"
    ]
  }
  ,
  {
    id: "usc-trustee-scholarship",
    name: "USC Trustee Scholarship (Full Tuition)",
    provider: "University of Southern California",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full undergraduate tuition (~$66,000 / year value)",
    deadline: "01 Dec",
    documents: ["Common Application with USC Writing Supplement","High school transcripts and test scores","Two teacher recommendations","School report"],
    steps: [
      "Submit Common Application to USC by December 1 scholarship priority deadline",
      "All early applicants automatically considered without extra application",
      "Finalists invited to on-campus or virtual interviews in February/March",
      "Awarded to top 100 incoming freshmen based on intellectual vigor"
    ]
  }
  ,
  {
    id: "provost-scholarship-uiuc",
    name: "Provost Scholarship at University of Illinois Urbana-Champaign",
    provider: "University of Illinois Urbana-Champaign (UIUC)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition and campus fees for four years",
    deadline: "01 Nov",
    documents: ["UIUC application submitted by Early Action deadline","Official academic records","English proficiency scores","Extracurricular profile"],
    steps: [
      "Submit freshman application to UIUC by November 1 Early Action deadline",
      "Automatic consideration based on comprehensive admissions review",
      "Awarded to highest-achieving international and domestic undergraduate students",
      "Maintained across four years with satisfactory academic progress"
    ]
  }
  ,
  {
    id: "belk-scholar-davidson",
    name: "John M. Belk Scholarship at Davidson College",
    provider: "Davidson College",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Comprehensive funding (tuition + fees + room + board) + two $3,000 special opportunity stipends",
    deadline: "15 Nov",
    documents: ["School counselor nomination by Nov 1","Davidson College admission application by Nov 15","Counselor recommendation and school report","Academic transcripts"],
    steps: [
      "Secondary school counselor nominates student by November 1",
      "Submit Davidson College admission application by November 15",
      "Committee selects 60 semifinalists and invites 30 finalists to Davidson",
      "Up to 8 scholars selected each year for full cost of attendance"
    ]
  }
  ,
  {
    id: "jefferson-scholars-uva",
    name: "Jefferson Scholars Foundation Scholarship at University of Virginia",
    provider: "Jefferson Scholars Foundation (UVA)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Total cost of attendance (tuition + room + board + books + enrichment stipend)",
    deadline: "15 Nov",
    documents: ["Nomination by secondary school or international at-large nomination","UVA undergraduate application","Leadership and citizenship achievements resume"],
    steps: [
      "Secured via high school nomination or International At-Large nomination process",
      "Submit application materials by mid-November",
      "Participate in virtual regional selection interviews",
      "Finalists attend Jefferson Scholars Selection Weekend in Charlottesville"
    ]
  }
  ,
  {
    id: "stamps-scholar-notre-dame",
    name: "Stamps Scholars Program at University of Notre Dame",
    provider: "University of Notre Dame & Stamps Scholars",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition and mandatory fees + $12,000 enrichment fund for research/travel",
    deadline: "01 Nov",
    documents: ["Notre Dame application submitted by Nov 1 (Restrictive Early Action)","Academic transcripts","Counselor and teacher recommendations","Stamps scholarship interview response"],
    steps: [
      "Apply to Notre Dame by Restrictive Early Action (November 1)",
      "Admissions committee selects candidates for the Stamps Scholars Program",
      "Participate in on-campus or virtual interview with faculty and Stamps Foundation",
      "Top scholars receive full tuition and $12,000 personal enrichment fund"
    ]
  }
  ,
  {
    id: "bu-trustee-scholarship",
    name: "Boston University Trustee Scholarship",
    provider: "Boston University",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full undergraduate tuition and mandatory undergraduate student fees",
    deadline: "01 Dec",
    documents: ["Common Application for Boston University by Dec 1","Trustee Scholarship essay answering one of BU's prompts","Secondary school credentials"],
    steps: [
      "Submit Common Application to Boston University by December 1",
      "Complete the Trustee Scholarship essay within the BU writing supplement",
      "Awarded to 20 exceptional international and US students each year",
      "Renewable for 4 years with minimum 3.00 GPA"
    ]
  }
  ,
  {
    id: "vv-giri-global-scholarship",
    name: "V.V. Giri Global Excellence Scholarship for Indian Students",
    provider: "University College Dublin (UCD, Ireland)",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% full tuition fee waiver commemorating India's 4th President V.V. Giri (UCD alumnus)",
    deadline: "28 Feb",
    documents: ["Indian passport","UCD course admission offer","Academic grade sheets (80%+)","Statement on leadership and Indo-Irish academic ties"],
    steps: [
      "Apply to undergraduate or master's program at UCD",
      "Submit scholarship motivation statement highlighting academic excellence",
      "Panel evaluates top Indian applicants across STEM, Business, and Humanities",
      "Full tuition fee covered for the degree program duration"
    ]
  }
  ,
  {
    id: "mpower-women-in-stem",
    name: "MPOWER Women in STEM Scholarship",
    provider: "MPOWER Financing",
    type: "merit",
    levels: ["ug","pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "female",
    states: "all",
    amount: "Grand Prize: $5,000; Honorable Mentions: $1,000 – $2,000",
    deadline: "31 Aug",
    documents: ["Acceptance letter or enrollment proof in US or Canadian partner university","Valid student visa (F-1 / Study Permit)","Short essay on STEM goals and impact"],
    steps: [
      "Open to female international students enrolled in STEM degree programs in US/Canada",
      "Submit application on mpowerfinancing.com",
      "Provide essay detailing how you will use your STEM degree to benefit society",
      "Winners awarded direct educational grants"
    ]
  }
  ,
  {
    id: "stantec-future-leaders",
    name: "Stantec Future Leaders STEAM Scholarship",
    provider: "Stantec & AISES / International Partners",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "$1,500 – $10,000 grant per student ($200,000 annual pool)",
    deadline: "15 Oct",
    documents: ["Enrollment verification in STEAM program (Architecture, Engineering, Environmental Sciences)","Academic transcripts","Statement of passion for sustainable design"],
    steps: [
      "Apply through Stantec Education Grants online application portal",
      "Demonstrate commitment to sustainable technology, community impact, and STEAM",
      "Selection committee assesses essay and academic record",
      "Grant disbursed directly to assist tuition and study resources"
    ]
  }
  ,
  {
    id: "hult-global-scholar-grant",
    name: "Hult Global Scholar Grant",
    provider: "Hult International Business School (Boston, London, Dubai)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition fee waiver for undergraduate business degree",
    deadline: "01 May",
    documents: ["Hult undergraduate application","High school transcripts (75%+)","Social impact / entrepreneurial essay","Admissions interview evaluation"],
    steps: [
      "Apply for undergraduate admission at Hult International Business School",
      "Complete the Global Scholar application essay detailing an entrepreneurial social impact initiative",
      "Interview with admissions dean and scholarship committee",
      "Awarded to top 10% of incoming undergraduate cohort"
    ]
  }
  ,
  {
    id: "nyit-international-leadership",
    name: "NYIT International Leadership Scholarship",
    provider: "New York Institute of Technology",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full undergraduate tuition renewable for up to four years",
    deadline: "17 Apr",
    documents: ["Admissions acceptance letter to New York Tech undergraduate degree program","High school academic transcripts showing 3.5+ GPA or 85%+ aggregate","One-page competitive essay on demonstrated leadership and career aspirations","CV or resume documenting 25–50+ hours of community service and extracurricular activities","Two letters of recommendation (one community supervisor, one teacher/counselor)","Valid Indian passport and English proficiency test scores (IELTS/TOEFL)"],
    steps: [
      "Apply for full-time undergraduate admission to NYIT via Common App or institutional portal",
      "Receive official acceptance letter and applicant portal credentials",
      "Complete the separate International Leadership Scholarship Application form",
      "Submit leadership essay, community service CV, and two recommendation letters before deadline"
    ]
  }
  ,
  {
    id: "stamps-scholar-miami",
    name: "Stamps Scholarship at University of Miami",
    provider: "University of Miami & Stamps Family Foundation",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + room + meal plan + health insurance + laptop + $12,000 enrichment fund",
    deadline: "01 Nov",
    documents: ["Common Application submitted to University of Miami by Nov 1","School report and official grades","Standardized test scores or test-optional materials","Recommendations"],
    steps: [
      "Submit undergraduate application by Early Decision I or Early Action (November 1)",
      "Semifinalists invited to write short essay and attend finalist interview",
      "Covers complete cost of attendance for 4 years of undergraduate study",
      "Enrichment fund supports study abroad, internships, and research"
    ]
  }
  ,
  {
    id: "emory-scholars-program",
    name: "Emory University Scholars Program",
    provider: "Emory University",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition, room, and board or partial tuition awards + enrichment grants",
    deadline: "15 Nov",
    documents: ["Common Application for Emory University by Nov 15 scholarship deadline","Secondary school report and high school transcripts","Two teacher evaluations"],
    steps: [
      "Select 'Emory University Scholar Programs' on Common App and submit by Nov 15",
      "No additional forms or nominations required",
      "Finalists invited to Emory Scholars Finalists Weekend in Atlanta (or virtual)",
      "Recipients join close-knit cohort with faculty mentoring and research funding"
    ]
  }
  ,
  {
    id: "mcdermott-scholar-ut-dallas",
    name: "Eugene McDermott Scholars Program at UT Dallas",
    provider: "University of Texas at Dallas",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + $1,400 monthly living stipend + study abroad fund + travel allowance",
    deadline: "01 Dec",
    documents: ["UT Dallas admission application","McDermott Scholars supplemental application","Resume of leadership & service","Two letters of recommendation"],
    steps: [
      "Apply for admission to UT Dallas by December 1",
      "Complete separate Eugene McDermott Scholars application online",
      "Finalists invited to McDermott Finalists Weekend for interviews and presentations",
      "Four years of complete financial support and individualized cultural travel"
    ]
  }
  ,
  {
    id: "fordham-presidential-scholarship",
    name: "Fordham University Presidential Scholarship",
    provider: "Fordham University",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition + room fees (up to full ride) renewable for four years",
    deadline: "01 Nov",
    documents: ["Common Application for Fordham University","Early Action submission by November 1","Secondary school report and high school transcripts"],
    steps: [
      "Apply to Fordham University by November 1 Early Action deadline",
      "Top candidates automatically evaluated based on academic GPA and rank",
      "Awarded to top entering freshmen in the incoming class",
      "Covers four years of undergraduate tuition and on-campus room"
    ]
  }
  ,
  {
    id: "stamps-scholar-virginia-tech",
    name: "Stamps Scholars Program at Virginia Tech",
    provider: "Virginia Tech Honors College & Stamps Scholars",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition, comprehensive fees, room, board, and multi-year enrichment funding",
    deadline: "10 Jan",
    documents: ["Virginia Tech undergraduate admission application submitted by Early Action deadline","Official secondary school transcripts and academic records","Honors College and Stamps supplemental application essays","Two teacher or counselor academic evaluations","Valid Indian passport"],
    steps: [
      "Submit undergraduate admission application to Virginia Tech by Early Action deadline (Nov 15)",
      "Complete and submit the Virginia Tech Honors College application",
      "Submit the Stamps Scholarship supplemental application and essays by January 10",
      "Participate in finalist interviews conducted by the Honors College selection committee"
    ]
  }
  ,
  {
    id: "ub-presidential-scholarship",
    name: "University at Buffalo (SUNY) Presidential Scholarship",
    provider: "University at Buffalo (SUNY) Honors College",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Up to $22,000 per year ($88,000 total over four years of undergraduate study)",
    deadline: "09 Jan",
    documents: ["Undergraduate application to University at Buffalo via Common App or SUNY Application","Official high school transcripts demonstrating top-tier academic standing (90%+ unweighted)","Honors College and Presidential Scholarship supplemental essay","Resume highlighting leadership, creative endeavors, and research interest","Letter of academic recommendation","Valid Indian passport"],
    steps: [
      "Submit UB undergraduate application by the November 1 priority deadline",
      "Activate UB student account and access the Honors College portal",
      "Complete the Presidential Scholarship application including supplemental essay and resume by January 9",
      "Finalist candidates complete video or virtual interviews with the selection committee"
    ]
  }
  ,
  {
    id: "ugc-single-girl-child-pg",
    name: "National Scholarship for Post Graduate Studies (Single Girl Child / Meritorious)",
    provider: "University Grants Commission (UGC)",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "female",
    states: "all",
    amount: "₹15,000 / month for 2 years (total ₹3.6 Lakh)",
    deadline: "31 Dec",
    documents: ["Single Girl Child affidavit on stamp paper attested by SDM","Graduation marksheet (60%+)","PG regular admission verification letter","Aadhaar card copy"],
    steps: [
      "Open to only girl child of parents enrolled in regular master's course",
      "Submit application on National Scholarship Portal",
      "University registrar verifies enrolment in recognized PG program",
      "Monthly DBT stipend disbursed through Canara Bank UGC portal"
    ]
  }
  ,
  {
    id: "odisha-ebc-sebc-state",
    name: "Odisha SEBC and EBC Post-Matric State Scholarship",
    provider: "Socially and Educationally Backward Classes Welfare Dept, Government of Odisha",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["obc","ews"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: ["OD"],
    amount: "Course fees support + annual maintenance stipend up to ₹10,000",
    deadline: "15 Jan",
    documents: ["Odisha SEBC / EBC certificate","Annual family income certificate","Marksheet of previous qualification","Bank account passbook copy","College admission receipt"],
    steps: [
      "Apply online on Odisha State Scholarship Portal (scholarship.odisha.gov.in)",
      "Fill online registration under SEBC / EBC Post-Matric scheme",
      "Principal verifies documents online through college portal login",
      "Disbursement via direct credit to student bank account"
    ]
  }
  ,
  {
    id: "maharashtra-open-merit-ug",
    name: "Maharashtra State Government Open Merit Scholarship",
    provider: "Directorate of Higher Education, Government of Maharashtra",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: ["MH"],
    amount: "₹1,000 / year merit grant",
    deadline: "31 Dec",
    documents: ["HSC (Class 12) marksheet with minimum 60% marks","Maharashtra Domicile Certificate","College admission fee receipt","Aadhaar linked bank account"],
    steps: [
      "Apply through MahaDBT under State Government Open Merit Scheme",
      "Upload Class 12 passing certificate and enrollment proof in BA/BSc/BCom",
      "College principal verifies academic merit record",
      "State treasury releases annual merit stipend"
    ]
  }
  ,
  {
    id: "pre-matric-minority-scheme",
    name: "Pre-Matric Scholarship Scheme for Minorities",
    provider: "Ministry of Minority Affairs (National Scholarship Portal)",
    type: "need",
    levels: ["class10"],
    categories: ["minority"],
    minScore: 50,
    maxIncome: 100000,
    gender: "any",
    states: "all",
    amount: "Admission & tuition fees + maintenance allowance up to ₹6,000/year",
    deadline: "30 Nov",
    documents: ["Self-declaration of minority community","Income certificate (<₹1 Lakh)","Previous class marksheet (50%+)","School verification form","Bank passbook"],
    steps: [
      "Apply online on National Scholarship Portal (scholarships.gov.in)",
      "Submit minority community self-declaration",
      "School Headmaster completes online biometric verification",
      "DBT release to student or parent joint bank account"
    ]
  }
  ,
  {
    id: "jn-tata-endowment-loan-scholarship",
    name: "JN Tata Endowment Loan Scholarship for Higher Education Abroad",
    provider: "JN Tata Endowment (Tata Trusts)",
    type: "both",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Loan scholarship up to ₹10,00,000 + gift scholarships up to ₹7,500,000 for top scholars",
    deadline: "21 Mar",
    documents: ["Official statement of purpose detailing international study plans and career roadmap","Proof of application or unconditional/conditional admission letter to recognized overseas university","Undergraduate and postgraduate mark sheets/degree transcripts","Letters of recommendation from professors or employers","Valid Indian passport and Aadhaar card"],
    steps: [
      "Complete online registration on the JN Tata Endowment portal during spring cycle",
      "Fill comprehensive application profile and upload academic dossier and statement of purpose",
      "Shortlisted applicants undergo an online diagnostic test evaluating analytical thinking",
      "Top finalists attend personal interview with expert panel in Mumbai or virtually"
    ]
  }
  ,
  {
    id: "narotam-sekhsaria-pg-scholarship",
    name: "Narotam Sekhsaria Post Graduate Scholarship",
    provider: "Narotam Sekhsaria Foundation",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Interest-free loan scholarship up to ₹20,00,000 for premier Indian and global institutions",
    deadline: "15 Mar",
    documents: ["Bachelor's degree transcripts with first-class distinction or equivalent GPA","Formal letter of admission to top-ranked graduate institution in India or abroad","Statement of purpose explaining scholarly purpose and social responsibility vision","Attested copies of 10th and 12th standard mark sheets","Two letters of recommendation from academic department heads or mentors"],
    steps: [
      "Submit online application form via Narotam Sekhsaria Foundation official portal",
      "Upload verified academic records, admission offer, and personal statement",
      "Undergo preliminary screening by the academic review committee",
      "Attend rigorous face-to-face interview session with domain experts and board trustees"
    ]
  }
  ,
  {
    id: "sbi-youth-for-india-fellowship",
    name: "SBI Youth for India Rural Development Fellowship",
    provider: "State Bank of India (SBI Foundation)",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly allowance of ₹16,000 + local travel stipend of ₹2,000 + readjustment grant of ₹70,000",
    deadline: "30 Apr",
    documents: ["Bachelor's degree completion certificate or final year graduation bonafide","Resume highlighting leadership initiatives, extracurriculars, or volunteering work","Government identity proof (Aadhaar / Voter ID / Passport)","Self-declaration of full-time 13-month commitment to grassroot rural immersion"],
    steps: [
      "Fill online registration and preliminary questionnaire on Youth for India portal",
      "Submit detailed essay outlining grassroot problem-solving approach and motivation",
      "Participate in online behavioral interview and situational judgment assessment",
      "Selected fellows receive orientation and placement with partner grassroots NGOs across India"
    ]
  }
  ,
  {
    id: "loreal-india-women-in-science",
    name: "L'Oréal India For Young Women In Science Scholarship",
    provider: "L'Oréal India Foundation",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 600000,
    gender: "female",
    states: "all",
    amount: "Up to ₹2,50,000 granted across 4 years for undergraduate STEM education",
    deadline: "07 Jan",
    documents: ["Class 12 board mark sheet with minimum 85% aggregate in PCB/PCM/PCMB","Proof of full-time admission to a recognized college/university in science or engineering","Family income certificate issued by competent revenue authority","Bank passbook copy linked to student's savings account","Aadhaar card copy"],
    steps: [
      "Submit online application form on Buddy4Study / L'Oréal portal",
      "Upload self-attested academic mark sheets, admission confirmation, and income proof",
      "Shortlisted candidates undergo telephonic interview round",
      "Final round interview conducted by distinguished panel of scientists and educators"
    ]
  }
  ,
  {
    id: "kotak-kanya-scholarship",
    name: "Kotak Kanya Scholarship for Girl Students",
    provider: "Kotak Education Foundation",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 600000,
    gender: "female",
    states: "all",
    amount: "₹1,50,000 per academic year until graduation (covers tuition, hostel, and academic materials)",
    deadline: "30 Sep",
    documents: ["Class 12 mark sheet showing 75%+ marks or equivalent CGPA","Proof of admission in 1st year professional graduation (Engineering, MBBS, Law, Architecture)","Annual family income certificate (< ₹6,00,000)","Aadhaar card and bank account details of applicant","College fee structure breakdown"],
    steps: [
      "Register on Kotak Kanya online application portal",
      "Complete personal, academic, and household socio-economic questionnaire",
      "Document verification by Kotak Education Foundation scrutiny team",
      "Virtual or in-person panel interview followed by scholarship grant release"
    ]
  }
  ,
  {
    id: "rolls-royce-unnati-stem",
    name: "Rolls-Royce Unnati Scholarship for Women Engineering Students",
    provider: "Rolls-Royce India",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 400000,
    gender: "female",
    states: "all",
    amount: "Fixed grant of ₹35,000 towards engineering tuition, lab resources, and course books",
    deadline: "31 Aug",
    documents: ["Class 10 and 12 mark sheets demonstrating academic proficiency","Enrollment receipt/ID card in 1st/2nd/3rd year of B.E./B.Tech program at AICTE recognized college","Valid family income certificate proving household income below ₹4,00,000","Government photo ID (Aadhaar card)","Applicant bank passbook details"],
    steps: [
      "Apply online through Rolls-Royce Unnati CSR scholarship portal",
      "Submit verified enrollment certificate from the college registrar",
      "Telephonic verification and profile shortlisting based on need and merit",
      "Direct bank transfer (DBT) of scholarship funds to selected scholars"
    ]
  }
  ,
  {
    id: "ongc-merit-scholarship-sc-st",
    name: "ONGC Foundation Merit Scholarship for SC/ST Students",
    provider: "ONGC Foundation (Oil and Natural Gas Corporation)",
    type: "both",
    levels: ["ug","pg"],
    categories: ["sc","st"],
    minScore: 60,
    maxIncome: 450000,
    gender: "any",
    states: "all",
    amount: "₹48,000 per annum (₹4,000 per month) for Engineering, MBBS, MBA, and Master's in Geophysics",
    deadline: "15 Jan",
    documents: ["Caste Certificate (SC/ST) issued by competent revenue authority","Annual family income certificate showing total earnings below ₹4.5 Lakhs","Class 12 / Bachelor mark sheet showing 60%+ marks or 6.0 CGPA","Proof of admission in 1st year of eligible professional course","PAN card, Aadhaar card, and student bank passbook copy"],
    steps: [
      "Register on ONGC Foundation portal (ongcscholar.org)",
      "Fill online application form for SC/ST category category scheme",
      "Upload self-attested documents and get institutional endorsement form signed by Dean/Principal",
      "ONGC review board announces merit list and disburses grants via Direct Benefit Transfer"
    ]
  }
  ,
  {
    id: "lic-golden-jubilee-scholarship",
    name: "LIC Golden Jubilee Scholarship Scheme",
    provider: "Life Insurance Corporation of India (LIC)",
    type: "both",
    levels: ["ug","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "₹20,000 to ₹40,000 per annum for higher secondary, graduation, and professional courses",
    deadline: "22 Dec",
    documents: ["Class 10 or 12 mark sheet with minimum 60% aggregate marks","Proof of admission in recognized college, university, or polytechnic institution","Income certificate proving parental income within ₹2,50,000 per annum","Aadhaar card copy","Active bank account passbook copy with IFSC code"],
    steps: [
      "Apply online through LIC of India Golden Jubilee Foundation official portal",
      "Select divisional office based on your domicile district",
      "Submit completed profile form and receive application acknowledgement slip",
      "LIC Divisional Office shortlists candidates based on merit rank and family income verification"
    ]
  }
  ,
  {
    id: "sbif-asha-scholarship",
    name: "SBIF Asha Scholarship Program for Meritorious Undergraduates",
    provider: "State Bank of India Foundation (SBIF)",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 300000,
    gender: "any",
    states: "all",
    amount: "Up to ₹50,000 for one academic year to support tuition and educational expenses",
    deadline: "30 Nov",
    documents: ["Class 12 board examination mark sheet showing 75%+ marks","Admission letter or institutional bonafide certificate for 1st year degree program","Family income certificate issued by Tehsildar or revenue authority (< ₹3 Lakhs)","Identity card and government-issued photo ID (Aadhaar Card)","Applicant's bank account details"],
    steps: [
      "Log in to the SBIF Asha portal and fill out the online scholarship application form",
      "Upload scanned academic transcripts, college enrollment proof, and income certificate",
      "Screening of applications followed by telephonic background verification",
      "Final merit list released and financial grant transferred to beneficiary account"
    ]
  }
  ,
  {
    id: "siemens-engineering-scholarship",
    name: "Siemens Scholarship Program for Government Engineering Students",
    provider: "Siemens India",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 200000,
    gender: "any",
    states: "all",
    amount: "Full tuition reimbursement + book allowance + laptop grant + holistic internship & mentorship",
    deadline: "20 Oct",
    documents: ["SSC (10th) mark sheet with minimum 60% and HSC (12th) with minimum 50% aggregate","First year admission confirmation in government engineering college (Electrical, Mechanical, CS, IT)","Family income certificate issued by competent government authority (< ₹2,00,000)","College fee structure and tuition receipt","Aadhaar card copy"],
    steps: [
      "Complete online application form on the Siemens Scholarship Program portal",
      "Submit academic records, government college enrollment details, and family financial papers",
      "Shortlisted applicants participate in online cognitive assessment and video interview",
      "Selected scholars receive 4 years of financial support and structured Siemens industrial training"
    ]
  }
  ,
  {
    id: "legrand-empowering-scholarship",
    name: "Legrand Empowering Scholarship Program for Girls in STEM",
    provider: "Legrand India CSR",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 500000,
    gender: "female",
    states: "all",
    amount: "60% of annual course tuition fee up to ₹60,000 per year (or ₹1,00,000 for special categories)",
    deadline: "31 Aug",
    documents: ["Class 10 and 12 mark sheets demonstrating minimum 70% marks","Proof of admission in B.Tech, B.E., B.Arch, or B.Sc in STEM disciplines","Valid annual income certificate showing earnings below ₹5 Lakhs","Aadhaar card and bank account details of applicant","College bonafide certificate"],
    steps: [
      "Submit online application form with verified personal and academic credentials",
      "Upload self-attested copies of 12th scorecards and college admission fee slips",
      "Shortlisting based on merit-cum-need criteria followed by telephonic verification interview",
      "Final selection announcement and grant disbursement to college fee account"
    ]
  }
  ,
  {
    id: "sitaram-jindal-foundation-scheme",
    name: "Sitaram Jindal Foundation Merit-cum-Means Scholarship Scheme",
    provider: "Sitaram Jindal Foundation",
    type: "both",
    levels: ["ug","pg","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 65,
    maxIncome: 400000,
    gender: "any",
    states: "all",
    amount: "Monthly stipend from ₹1,100 to ₹3,200 per month (plus ₹1,000/mo extra for hostellers)",
    deadline: "31 Dec",
    documents: ["Attested copy of marks card of the previous qualifying examination","Income certificate issued by competent authority (< ₹4 Lakhs for non-salaried / ₹2.5L salaried)","College bonafide certificate and fee breakdown endorsed by Principal","Hostel warden certificate if claiming hosteller allowance","Aadhaar card copy"],
    steps: [
      "Download and print the official Sitaram Jindal scholarship application form",
      "Get the completed form attested and recommended by the college Principal or Head of Institution",
      "Attach certified mark sheets and income proof and mail to the Jindal Foundation trust office",
      "Foundation evaluates applications continuously and disburses scholarship cheques directly"
    ]
  }
  ,
  {
    id: "federal-bank-hormis-memorial",
    name: "Federal Bank Hormis Memorial Foundation Scholarship Scheme",
    provider: "Federal Bank Hormis Memorial Foundation",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 300000,
    gender: "any",
    states: ["KL","TN","KA","MH","GJ","DL"],
    amount: "100% reimbursement of tuition fees and mandatory expenses up to ₹1,00,000 per academic year",
    deadline: "15 Dec",
    documents: ["Proof of merit-based admission in 1st year MBBS, Engineering, Agriculture, BSc Nursing, or MBA","Income certificate issued by local village officer or Tahsildar (< ₹3 Lakhs)","Higher secondary (10+2) mark sheet and national entrance exam rank card (KEAM, NEET, JEE)","Residential certificate of domicile in eligible states","Federal Bank savings account passbook copy"],
    steps: [
      "Download application form from Federal Bank CSR portal or collect from nearest branch",
      "Submit completed application along with college fee receipts to the nearest Federal Bank branch",
      "Branch verification and onward transmission to Hormis Memorial Foundation CSR desk",
      "Final scholarship awardees announced and course fees directly reimbursed"
    ]
  }
  ,
  {
    id: "keep-india-smiling-foundational",
    name: "Keep India Smiling Foundational Scholarship Program",
    provider: "Colgate-Palmolive (India) Limited",
    type: "both",
    levels: ["ug","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 500000,
    gender: "any",
    states: "all",
    amount: "₹30,000 to ₹50,000 per year for 3–4 years of undergraduate or vocational professional studies",
    deadline: "31 Jan",
    documents: ["Class 12 board examination scorecard with minimum 60% marks","Proof of current admission in recognized undergraduate degree, diploma, or BDS/MBBS program","Income certificate / BPL ration card / IT return showing annual family income under ₹5,00,000","Passport size photograph and Aadhaar card","Active bank account details"],
    steps: [
      "Apply online through the Colgate Keep India Smiling portal",
      "Upload attested academic scorecards, enrollment certificate, and proof of family income",
      "Undergo telephonic verification and background check by the scrutiny team",
      "Successful applicants receive scholarship grants directly into their bank accounts"
    ]
  }
  ,
  {
    id: "santoor-scholarship-girls",
    name: "Santoor Women's Scholarship Program",
    provider: "Wipro Cares & Wipro Consumer Care",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "female",
    states: ["AP","KA","TG","CG"],
    amount: "₹24,000 per annum until completion of undergraduate course (3 or 4 years)",
    deadline: "15 Oct",
    documents: ["Class 10 and Class 12 passing certificate from a government school/junior college","Proof of enrollment in full-time 3/4-year degree course in Andhra Pradesh, Karnataka, Telangana, or Chhattisgarh","College identity card or bonafide certificate","Aadhaar card copy","Applicant bank passbook copy"],
    steps: [
      "Submit online application on Santoor Scholarship portal or send physical form via post",
      "Provide government school verification certificates and current college admission proof",
      "Screening of candidate profiles with preference given to rural and backward district applicants",
      "Award letters issued and annual scholarship amount credited directly via DBT"
    ]
  }
  ,
  {
    id: "miami-presidential-fellows",
    name: "Presidential Fellows Program at Miami University Ohio",
    provider: "Miami University (Ohio, USA)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition, comprehensive fees, on-campus housing, meal plan + $5,000 academic enrichment fund",
    deadline: "01 Dec",
    documents: ["Common Application submitted by December 1 with interest indicated in Honors College","Official secondary school transcripts showing top-percentile academic achievement","Two letters of academic recommendation","English proficiency exam scores (TOEFL / IELTS / Duolingo)","Valid Indian passport"],
    steps: [
      "Submit Common App to Miami University by December 1 priority deadline",
      "Indicate interest in Honors College and the Presidential Fellows Program",
      "Top finalists invited to participate in virtual interview day in February",
      "Selection committee announces full-ride Presidential Fellows awardees"
    ]
  }
  ,
  {
    id: "marquette-global-scholar",
    name: "Global Scholar Award at Marquette University",
    provider: "Marquette University (Milwaukee, USA)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full undergraduate tuition scholarship renewable for up to four years",
    deadline: "01 Feb",
    documents: ["Undergraduate application for admission to Marquette University","Official high school transcripts and academic records","Global Scholar supplemental application essay reflecting leadership and cross-cultural commitment","Teacher or counselor recommendation letter","Valid Indian passport"],
    steps: [
      "Apply for undergraduate admission to Marquette University before regular decision deadline",
      "Receive student portal credentials and access the Global Scholar scholarship application",
      "Submit competitive essay demonstrating global perspective and community service",
      "Scholarship committee selects and notifies recipients in late March"
    ]
  }
  ,
  {
    id: "utoronto-international-scholar",
    name: "International Scholar Award at University of Toronto (UTM & UTSC)",
    provider: "University of Toronto (Canada)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 88,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Up to $100,000 CAD awarded over four years ($25,000 CAD per year renewable)",
    deadline: "15 Jan",
    documents: ["OUAC / University of Toronto international undergraduate application","Official Grade 11 and Grade 12 predicted/interim academic scorecards","English language proficiency results (IELTS/TOEFL)","Valid Indian passport"],
    steps: [
      "Submit OUAC 105 or U of T International application by early January deadline",
      "Automatic consideration based on academic excellence upon admission to UTM or UTSC",
      "Submit all required academic transcripts via the Join U of T applicant portal",
      "Recipients notified simultaneously with their official offer of university admission"
    ]
  }
  ,
  {
    id: "aryabhata-science-ucd",
    name: "Aryabhata Science Scholarship for Indian Students",
    provider: "University College Dublin (UCD, Ireland)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "50% to 100% full tuition fee waiver for undergraduate science programs in UCD",
    deadline: "28 Feb",
    documents: ["Formal offer of admission to an undergraduate degree program in UCD College of Science","High school board transcripts showing exceptional marks in mathematics and sciences (85%+)","Scholarship personal statement outlining passion for scientific research and innovation","Valid Indian passport"],
    steps: [
      "Apply and receive conditional or firm offer of admission to UCD College of Science",
      "Access the UCD Scholarship Applications portal via SISWeb",
      "Submit Aryabhata Science Scholarship essay and supporting academic portfolio",
      "UCD India scholarship committee reviews submissions and awards tuition waivers"
    ]
  }
  ,
  {
    id: "pedro-zamora-young-leaders",
    name: "Pedro Zamora Young Leaders Scholarship Program",
    provider: "National AIDS Memorial",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Up to $5,000 scholarship grant towards higher education tuition and academic supplies",
    deadline: "15 Jul",
    documents: ["Proof of enrollment or acceptance into an accredited undergraduate university or college","Essay detailing community leadership, advocacy, social justice, or public health initiative","At least one letter of recommendation from an educator or community mentor","Official secondary or university academic transcripts","Valid photo identification"],
    steps: [
      "Complete online application on the National AIDS Memorial scholarship portal",
      "Upload personal statement detailing your community service, public health leadership, or advocacy work",
      "Provide academic references and official institutional transcripts",
      "Selection committee interviews finalists and distributes non-repayable education grants"
    ]
  }
  ,
  {
    id: "educations-com-study-bachelor-usa",
    name: "Study a Bachelor's in the USA Scholarship",
    provider: "educations.com",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "$5,000 tuition grant awarded directly to student's host college or university",
    deadline: "30 Jun",
    documents: ["Valid acceptance letter to an accredited undergraduate degree program in the United States","Valid student visa (F-1) or proof of study authorization upon admission","Short essay describing why you chose the US and how you plan to foster global perspective","High school graduation transcript","Valid Indian passport"],
    steps: [
      "Submit online application form via educations.com international portal",
      "Submit the required reflective essay on international student leadership",
      "Finalists contacted to provide formal proof of university acceptance and visa eligibility",
      "Winner announced in August and funding remitted directly to the university bursar"
    ]
  }
  ,
  {
    id: "teach-for-india-fellowship",
    name: "Teach For India 2-Year Leadership Fellowship",
    provider: "Teach For India",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly stipend of ₹23,040 + housing allowance (HRA) up to ₹10,000/mo + school resources",
    deadline: "15 Mar",
    documents: ["Undergraduate degree completion certificate or final year bonafide from recognized university","Detailed resume showcasing extracurricular leadership and communication skills","Government photo ID (Aadhaar / Voter ID / Passport)","Two professional or academic references"],
    steps: [
      "Submit initial online application form and an essay on educational equity in India",
      "Complete online analytical, verbal, and situational judgment test (AMCAT)",
      "Participate in phone interview assessing core values and problem-solving grit",
      "Attend full-day assessment center featuring sample teaching lesson, group activity, and personal interview"
    ]
  }
  ,
  {
    id: "tata-trusts-medical-healthcare",
    name: "Tata Trusts Medical and Healthcare Higher Education Scholarship",
    provider: "Tata Trusts",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 450000,
    gender: "any",
    states: "all",
    amount: "Up to ₹1,00,000 per year towards tuition and lab fees for MBBS, BDS, and PG Medical disciplines",
    deadline: "31 Oct",
    documents: ["NEET score card and state/all-India counseling allocation letter","First year or ongoing year tuition fee receipts from recognized government/private medical college","Family income certificate issued by competent authority (< ₹4.5 Lakhs)","Previous academic year mark sheets (minimum 70% aggregate)","Aadhaar card and cancelled cheque/bank passbook copy"],
    steps: [
      "Register on the Tata Trusts scholarship application portal during open window",
      "Select Medical & Healthcare stream and enter academic score and family earnings",
      "Upload self-attested documents, fee structures, and verified bonafide certificate",
      "Trust committee reviews applications and disburses tuition aid directly to bank account"
    ]
  }
  ,
  {
    id: "schaeffler-india-hope-engineering",
    name: "Schaeffler India Hope Engineering Scholarship Program",
    provider: "Schaeffler India CSR",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 500000,
    gender: "any",
    states: ["GJ","MH","TN"],
    amount: "₹75,000 per year towards tuition and books for 4-year engineering studies",
    deadline: "15 Sep",
    documents: ["Class 12 board examination scorecard with minimum 60% marks in science","Admission confirmation in 1st year B.E./B.Tech in recognized government or private engineering institute","Family income certificate proving gross annual income under ₹5 Lakhs","Government photo ID (Aadhaar card) and domicile certificate of Gujarat, Maharashtra, or Tamil Nadu","Student bank account passbook copy"],
    steps: [
      "Apply online through the Schaeffler Hope Engineering CSR portal",
      "Upload verified academic mark sheets, college fee receipts, and domicile records",
      "Document screening followed by telephonic verification interview",
      "Final selection and electronic transfer of grant to student bank account"
    ]
  }
  ,
  {
    id: "vivo-for-education-scholarship",
    name: "Vivo for Education Scholarship Program for Higher Studies",
    provider: "Vivo India CSR",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 500000,
    gender: "any",
    states: "all",
    amount: "One-time scholarship grant of ₹50,000 to cover annual college tuition fees",
    deadline: "20 Nov",
    documents: ["Class 12 scorecard with minimum 70% aggregate marks","Proof of current admission in undergraduate course at recognized university or college","Income certificate proving family income less than ₹5,00,000 per annum","Aadhaar card and valid photo identity proof","Applicant's active bank passbook details"],
    steps: [
      "Fill online application form on the Vivo for Education portal",
      "Submit academic documents, college fee challan, and family income certificate",
      "Shortlisting based on academic merit and socio-economic vulnerability",
      "Grant disbursed directly to selected students to cover educational fees"
    ]
  }
  ,
  {
    id: "daad-wise-research-internship",
    name: "DAAD WISE Working Internships in Science and Engineering",
    provider: "German Academic Exchange Service (DAAD)",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly stipend of €992 + travel subsidy of €1,075 + comprehensive health insurance",
    deadline: "01 Nov",
    documents: ["DAAD online portal application form and curriculum vitae (CV)","Formal invitation/acceptance letter from a German professor or research host","Institutional approval/no-objection certificate from Indian university Dean/HOD","Academic transcripts of all completed semesters","Valid Indian passport"],
    steps: [
      "Identify and secure an internship placement with a German public university professor",
      "Register on the DAAD scholarship portal during open application call",
      "Upload CV, project proposal summary, invitation letter, and institutional endorsement",
      "DAAD selection committee evaluates research synergy and announces awardees"
    ]
  }
  ,
  {
    id: "swiss-government-excellence-scholarship",
    name: "Swiss Government Excellence Scholarships for Foreign Scholars",
    provider: "Federal Commission for Scholarships for Foreign Students (FCS), Switzerland",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly living stipend (CHF 1,920 for PhD) + tuition fee exemption + mandatory health insurance + return flight",
    deadline: "12 Nov",
    documents: ["FCS application form with short research proposal (max 5 pages)","Acceptance letter from a professor at an eligible Swiss cantonal university or ETH/EPFL","Two confidential letters of recommendation from academic referees","Attested degree certificates and grade sheets","Medical certificate and copy of valid passport"],
    steps: [
      "Obtain written agreement from a Swiss university professor willing to supervise research",
      "Request official application package from the Swiss Embassy in New Delhi",
      "Submit three complete hardcopy dossiers to the Swiss Embassy before national deadline",
      "FCS scientific committee evaluates proposals and issues fellowship offers"
    ]
  }
  ,
  {
    id: "charpak-master-scholarship-france",
    name: "Charpak Master's Scholarship Program",
    provider: "Embassy of France in India / Campus France",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly living allowance of €860 + student visa fee waiver + tuition waiver up to €5,000 + social security coverage",
    deadline: "20 Mar",
    documents: ["Proof of application or acceptance letter into a Master's degree in a French higher education institution","Curriculum vitae (max 2 pages) and statement of purpose (max 2 pages)","Academic mark sheets for Class 12 and all undergraduate semesters","French language proficiency certificate (optional/if applicable) and English scores","Valid Indian passport"],
    steps: [
      "Apply to eligible Master's degree programs at French institutions via Campus France / Études en France",
      "Create account on the Institut Français India scholarship portal",
      "Submit online application dossier with statement of purpose and university choices",
      "French Embassy jury reviews academic merit and announces Charpak laureates"
    ]
  }
  ,
  {
    id: "singapore-international-graduate-award",
    name: "Singapore International Graduate Award (SINGA)",
    provider: "A*STAR, NTU, NUS & SUTD (Singapore)",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full PhD tuition support + monthly stipend of S$2,700 to S$3,200 + S$1,500 one-time airfare grant + S$1,000 settling-in allowance",
    deadline: "01 Dec",
    documents: ["Official bachelor's and master's academic transcripts and degree certificates","Two online recommendation reports from academic referees","Passport copy and recent passport-size photograph","Proposed research interest description in biomedical sciences or physical sciences/engineering"],
    steps: [
      "Explore research areas and supervisors across A*STAR research institutes and NTU/NUS/SUTD labs",
      "Submit online scholarship application through the A*STAR SINGA portal",
      "Nominate two academic referees who will submit confidential recommendation letters online",
      "Shortlisted candidates attend virtual technical interviews with faculty panel"
    ]
  }
  ,
  {
    id: "hong-kong-phd-fellowship-scheme",
    name: "Hong Kong PhD Fellowship Scheme (HKPFS)",
    provider: "Research Grants Council (RGC) of Hong Kong",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Annual stipend of HK$337,200 (~US$43,230) + conference/research travel allowance of HK$14,000/year for 3 years",
    deadline: "01 Dec",
    documents: ["Initial HKPFS online application reference number from RGC portal","Full PhD admission application submitted to participating Hong Kong university (HKU, CUHK, HKUST, etc.)","Undergraduate and postgraduate transcripts and degree certificates","Research proposal and two confidential referee reports","Valid Indian passport"],
    steps: [
      "Submit initial online application via RGC HKPFS electronic portal to obtain HKPFS reference number",
      "Submit formal PhD applications to up to two participating universities quoting HKPFS reference number",
      "Universities nominate top applicants to the RGC selection panel",
      "RGC Subject Panels review international nominees and declare fellowship results in March"
    ]
  }
  ,
  {
    id: "monash-international-leadership-scholarship",
    name: "Monash International Leadership Scholarship",
    provider: "Monash University (Australia)",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 90,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% full course tuition fees paid until minimum number of degree points achieved",
    deadline: "15 Jan",
    documents: ["Full unconditional offer letter of admission to undergraduate or postgraduate coursework degree at Monash","Certified academic transcripts and high school / graduation mark sheets","500-word personal statement demonstrating leadership potential and university ambassador vision","Valid Indian passport"],
    steps: [
      "Apply for full-time on-campus undergraduate or master's program at Monash University",
      "Receive full unconditional study offer from Monash admissions",
      "Submit separate online International Leadership Scholarship application form with personal statement",
      "Monash selection committee awards competitive 100% tuition waivers to outstanding scholars"
    ]
  }
  ,
  {
    id: "aditya-birla-scholarship-programme",
    name: "Aditya Birla Group Scholarship Programme",
    provider: "Aditya Birla Centre for Community Initiatives and Rural Development",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 85,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹1,00,000/year for Engineering (IITs/BITS) / ₹1,75,000/year for Management (IIMs/XLRI) / ₹1,80,000 for Law (NLUs)",
    deadline: "15 Aug",
    documents: ["Top-tier entrance rank verification (JEE Advanced / CAT / CLAT) at premier partner institutes","Completed Aditya Birla Scholarship questionnaire and essay on leadership and personal philosophy","Class 10 and 12 mark sheets and prior degree records","Dean/Director endorsement from participating premier institute"],
    steps: [
      "Eligible top rankers admitted into IITs, BITS, IIMs, XLRI, and NLUs receive invitation through institute Dean",
      "Submit comprehensive application form and two reflective essays",
      "Independent assessment panel evaluates academic track record and leadership potential",
      "Shortlisted finalists attend personal interviews with eminent jury in Mumbai"
    ]
  }
  ,
  {
    id: "op-jindal-engineering-management",
    name: "OP Jindal Engineering & Management Scholarship (OPJEMS)",
    provider: "OP Jindal Group",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "₹1,50,000 for Management students / ₹80,000 for Engineering students",
    deadline: "25 Aug",
    documents: ["Institutional bonafide from designated OPJEMS partner college (top IITs, NITs, and IIMs)","Previous academic year CGPA/scorecard demonstrating top-20 rank in batch","Government photo identity proof (Aadhaar / Voter ID)","Applicant bank account details"],
    steps: [
      "Designated partner engineering and management institutions nominate top academic performers",
      "Nominated students take an online behavioral and leadership test conducted by OPJEMS",
      "Top shortlisted candidates participate in personal interview round with industry leaders",
      "Merit list published and scholarships awarded at national convocation"
    ]
  }
  ,
  {
    id: "dr-reddy-sashakt-scholarship",
    name: "Dr. Reddy's Foundation Sashakt Scholarship for Young Women",
    provider: "Dr. Reddy's Foundation",
    type: "merit",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "female",
    states: "all",
    amount: "₹2,40,000 across 3 years (₹80,000/year) covering tuition, books, and living expenses for pure science B.Sc",
    deadline: "30 Nov",
    documents: ["Class 12 board examination scorecard with exceptional marks in science subjects","Confirmed admission offer into B.Sc pure/natural sciences in designated premier institutions","Statement of purpose describing passion for scientific inquiry and research career ambition","Class 10 certificate and Aadhaar card","Applicant bank passbook copy"],
    steps: [
      "Apply online through the Sashakt Scholarship portal after securing admission in eligible science colleges",
      "Upload 12th board marks, admission slip, and personal statement of purpose",
      "Screening of academic credentials and essays by foundation mentors",
      "Selected women scholars receive annual grant and mentorship from senior women scientists"
    ]
  }
  ,
  {
    id: "medha-britti-puraskar-odisha",
    name: "Odisha e-Medhabruti Merit Scholarship Scheme",
    provider: "Higher Education Department, Government of Odisha",
    type: "merit",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 600000,
    gender: "any",
    states: ["OD"],
    amount: "₹10,000/year for general degree / ₹20,000/year for technical & professional undergraduate courses",
    deadline: "31 Dec",
    documents: ["Odisha resident/domicile certificate issued by competent revenue authority","Annual family income certificate (< ₹6,00,000)","Class 12 mark sheet with minimum 60% aggregate marks","College admission receipt and institutional bonafide certificate","Aadhaar card linked with active bank account"],
    steps: [
      "Register on the Odisha State Scholarship Portal (scholarship.odisha.gov.in)",
      "Select e-Medhabruti Junior, Senior, or Technical/Professional scholarship scheme",
      "Fill student profile details and link Aadhaar-seeded bank account",
      "Institute validates application online followed by State nodal officer sanction and DBT transfer"
    ]
  }
  ,
  {
    id: "kind-circle-merit-scholarship",
    name: "Kind Circle Scholarship for Meritorious Students",
    provider: "Kind Circle Foundation",
    type: "both",
    levels: ["ug","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 400000,
    gender: "any",
    states: "all",
    amount: "Up to ₹12,000 per annum to cover institutional fees, books, and essential study materials",
    deadline: "31 Dec",
    documents: ["Class 10 and 12 mark sheets demonstrating academic excellence (75%+)","Family income certificate showing household earnings below ₹4,00,000","College admission slip and fee receipt for the current academic session","Aadhaar card copy","Student's bank account passbook copy"],
    steps: [
      "Submit online application through Kind Circle scholarship portal",
      "Upload self-attested copies of academic mark cards, college enrollment proof, and income certificate",
      "Telephone verification round to understand financial need and academic motivation",
      "Direct disbursement of scholarship funds into the student's personal bank account"
    ]
  }
  ,
  {
    id: "tata-housing-wings-scholarship",
    name: "Tata Housing Wings Scholarship for Girls in Civil Engineering & Architecture",
    provider: "Tata Housing Development Company Limited",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 300000,
    gender: "female",
    states: "all",
    amount: "Up to ₹60,000 or 80% of tuition fee per year for B.Tech Civil Engineering or B.Arch courses",
    deadline: "15 Jan",
    documents: ["Proof of admission in 2nd year of B.E./B.Tech (Civil Engineering) or B.Arch at AICTE/CoA approved college","Annual family income certificate below ₹3,00,000 issued by Tehsildar/competent authority","1st year engineering/architecture mark sheets with minimum 60% aggregate","Aadhaar card copy","Bank passbook details with cancelled cheque"],
    steps: [
      "Fill online application form on Tata Housing Wings scholarship portal",
      "Submit 1st year engineering mark sheets, college fee receipts, and income documentation",
      "Verification of documents and need evaluation by Tata Housing CSR team",
      "Scholarship grant disbursed to cover college fee expenses"
    ]
  }
  ,
  {
    id: "mukhymantri-yuva-swavalamban-gujarat",
    name: "Mukhymantri Yuva Swavalamban Yojana (MYSY)",
    provider: "Education Department, Government of Gujarat",
    type: "both",
    levels: ["ug","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 600000,
    gender: "any",
    states: ["GJ"],
    amount: "50% tuition fee assistance (up to ₹2,00,000/yr for Medical, ₹50,000/yr for Engineering) + hostel stipend",
    deadline: "31 Dec",
    documents: ["Class 10 or 12 board scorecard with 80th percentile or above","Gujarat domicile/residential certificate","Family income certificate showing total annual income within ₹6,00,000","College admission confirmation letter and fee structure challan","Aadhaar card and bank account details linked to student"],
    steps: [
      "Register on MYSY portal (mysy.guj.nic.in) using board exam roll number",
      "Fill student academic details, college admission quota, and family income particulars",
      "Visit nearest designated Help Centre with original documents for in-person verification",
      "Department of Higher Education approves and releases financial grant directly into bank account"
    ]
  }
  ,
  {
    id: "jagananna-vidya-deevena-ap",
    name: "Jagananna Vidya Deevena Fee Reimbursement Scheme",
    provider: "Higher Education Department, Government of Andhra Pradesh",
    type: "need",
    levels: ["ug","pg","diploma"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: ["AP"],
    amount: "100% complete fee reimbursement credited directly into mother's bank account in quarterly installments",
    deadline: "31 Jan",
    documents: ["Rice card / BPL ration card / certified income certificate (< ₹2.5 Lakhs)","College admission confirmation and tuition fee receipt","Aadhaar cards of both student and mother","Mother's active bank account passbook copy","75% minimum institutional attendance certification"],
    steps: [
      "Apply through Village/Ward Volunteer or Grama Ward Sachivalayam portal (JnanaBhumi)",
      "College Principal verifies student admission and attendance records",
      "Welfare and Education Assistant conducts door-to-door physical verification",
      "Quarterly full tuition reimbursement credited directly to the mother's bank account"
    ]
  }
  ,
  {
    id: "kerala-suvarna-jubilee-scholarship",
    name: "Suvarna Jubilee Merit Scholarship",
    provider: "Directorate of Collegiate Education (DCE), Government of Kerala",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 50,
    maxIncome: 100000,
    gender: "any",
    states: ["KL"],
    amount: "₹10,000 per annum for undergraduate and postgraduate students from BPL households",
    deadline: "31 Dec",
    documents: ["BPL certificate issued by competent local authority (Panchayat/Municipality/Corporation)","Class 12 / Degree final mark list with minimum 50% aggregate marks","Institutional bonafide certificate from government or aided college in Kerala","Kerala domicile proof","Applicant bank passbook copy"],
    steps: [
      "Register online on the DCE Scholarship portal (dcescholarship.kerala.gov.in)",
      "Fill application for Suvarna Jubilee Merit Scholarship and submit institutional details",
      "Submit printout along with BPL certificate and mark sheets to the college office for verification",
      "College verifies and forwards data to DCE for direct electronic benefit disbursement"
    ]
  }
  ,
  {
    id: "aditya-birla-capital-scholarship",
    name: "Aditya Birla Capital Scholarship Program",
    provider: "Aditya Birla Capital Foundation",
    type: "both",
    levels: ["class10","class12","ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 60,
    maxIncome: 600000,
    gender: "any",
    states: "all",
    amount: "₹18,000 – ₹60,000 per year (school to professional undergraduate courses)",
    deadline: "30 Sep",
    documents: ["Previous academic year marksheet (minimum 60% aggregate)","Current year admission proof and college/school fee receipt","Family income certificate showing annual income up to ₹6,00,000","Aadhaar card and bank passbook copy"],
    steps: [
      "Register on the Aditya Birla Capital Scholarship portal (Buddy4Study)",
      "Complete online application form with academic and family income details",
      "Upload self-attested marksheets, current admission proof, and fee receipt",
      "Shortlisted candidates attend telephonic interview before grant disbursal"
    ]
  }
  ,
  {
    id: "swami-dayanand-merit-scholarship",
    name: "Swami Dayanand Education Foundation Merit-cum-Means Scholarship",
    provider: "Swami Dayanand Education Foundation",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 80,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "Up to ₹50,000 per year (up to ₹2,00,000 across 4 years for STEM, Medical & Architecture)",
    deadline: "31 Dec",
    documents: ["Class 10 and Class 12 marksheets (80%+ or 8.0 CGPA) and JEE/NEET rank card","College admission letter and tuition fee receipts","Family income proof (ITR / salary slip / Tehsildar income certificate ≤ ₹8,00,000)","Electricity bills of last 6 months and residential photos","Aadhaar card and student bank passbook copy"],
    steps: [
      "Create applicant profile on the Swami Dayanand Education Foundation portal",
      "Upload academic records, entrance exam rank, income proof, and college fee receipts",
      "Pass initial eligibility screening and document verification",
      "Attend virtual video interview with the selection board for scholarship award"
    ]
  }
  ,
  {
    id: "panasonic-ratti-chhatr-scholarship",
    name: "Panasonic Ratti Chhatr Scholarship",
    provider: "Panasonic Life Solutions India",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 800000,
    gender: "any",
    states: "all",
    amount: "₹42,500 per year (₹1,70,000 over 4 years) towards B.E./B.Tech tuition at IITs",
    deadline: "31 Aug",
    documents: ["Class 12 board examination marksheet (minimum 75% marks)","First-year B.E./B.Tech admission confirmation at an Indian Institute of Technology (IIT)","Family income certificate showing gross annual income up to ₹8,00,000","JEE Advanced rank card and institute fee receipt","Aadhaar card and bank passbook copy"],
    steps: [
      "Submit online application on the Panasonic Ratti Chhatr portal after IIT admission",
      "Upload JEE scorecard, Class 12 marksheet, income proof, and IIT enrollment letter",
      "Shortlisted candidates undergo online aptitude assessment and personal interview",
      "Selected IIT scholars receive annual financial assistance throughout their 4-year B.Tech"
    ]
  }
  ,
  {
    id: "ficci-flo-scholarship",
    name: "FICCI FLO Scholarship for Women",
    provider: "FICCI Ladies Organisation (FLO)",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 70,
    maxIncome: 500000,
    gender: "girl",
    states: "all",
    amount: "Up to ₹50,000 per year covering college tuition and professional skill development",
    deadline: "Rolling / Chapter cycles",
    documents: ["Academic transcripts of Class 12 / graduation with strong academic merit","Admission confirmation or bonafide certificate from recognized university/college","Family income certificate and single girl child / need supporting declaration","Statement of purpose and two passport-size photographs","Aadhaar card and bank passbook copy"],
    steps: [
      "Check regional FICCI FLO chapter scholarship announcement and eligibility circular",
      "Submit scholarship application form along with academic and income documentation",
      "Shortlisted female candidates attend panel interview with FLO education committee",
      "Selected scholars receive direct tuition fee disbursement and mentorship"
    ]
  }
  ,
  {
    id: "ongc-scholarship-obc-ews",
    name: "ONGC Foundation Merit Scholarship for OBC, EWS & General Students",
    provider: "ONGC Foundation (Oil and Natural Gas Corporation)",
    type: "both",
    levels: ["ug","pg"],
    categories: ["obc","ews","general"],
    minScore: 60,
    maxIncome: 200000,
    gender: "any",
    states: "all",
    amount: "₹48,000 per annum (₹4,000/month) for Engineering, MBBS, MBA & Master's in Geology/Geophysics",
    deadline: "15 Jan",
    documents: ["Class 12 / Bachelor's degree marksheet with minimum 60% marks or 6.0 CGPA","First-year admission proof in Engineering, MBBS, MBA, or Master's in Geology/Geophysics","Income certificate showing family annual income ≤ ₹2,00,000 (≤ ₹4.5L for SC/ST separate track)","OBC-NCL or EWS certificate (if applying under reserved quotas)","PAN card, Aadhaar card, and bank passbook copy"],
    steps: [
      "Apply online at ONGC Foundation Scholarship portal (ongcscholar.org) under OBC or General/EWS track",
      "Upload attested marksheets, income certificate, and college fee receipt",
      "Submit printed application form certified by your Head of Institution/Dean",
      "ONGC publishes zone-wise merit lists and transfers ₹48,000 annually via DBT"
    ]
  }
  ,
  {
    id: "lic-hfl-vidyadhan-scholarship",
    name: "LIC HFL Vidyadhan Scholarship",
    provider: "LIC Housing Finance Limited (CSR)",
    type: "both",
    levels: ["class12","ug","pg"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 60,
    maxIncome: 360000,
    gender: "any",
    states: "all",
    amount: "₹15,000/year (Class 11–12), ₹25,000/year (UG), and ₹20,000–₹30,000/year (PG)",
    deadline: "30 Sep",
    documents: ["Previous qualifying exam marksheet (minimum 60% aggregate)","Current academic year admission letter / bonafide certificate / fee receipt","Family income proof showing annual household income ≤ ₹3,60,000","Crisis proof (if applicable, e.g., single-parent or medical hardship)","Aadhaar card and bank account details"],
    steps: [
      "Register on the LIC HFL Vidyadhan online portal (Buddy4Study)",
      "Select appropriate education category (Class 11–12, Graduation, or Post-Graduation)",
      "Upload academic transcripts, income proof, and enrollment confirmation",
      "Shortlisted candidates pass telephonic verification before final selection"
    ]
  }
  ,
  {
    id: "nikon-scholarship-program",
    name: "Nikon Scholarship Program",
    provider: "Nikon India Private Limited",
    type: "both",
    levels: ["diploma","ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 50,
    maxIncome: 600000,
    gender: "any",
    states: "all",
    amount: "Up to ₹1,00,000 towards tuition fees for photography-related courses",
    deadline: "31 Dec",
    documents: ["Class 12 pass marksheet","Enrollment proof in a recognized photography course (duration ≥ 3 months)","Family income certificate proving annual income below ₹6,00,000","Portfolio of original photographs and statement of purpose","Aadhaar card and bank passbook copy"],
    steps: [
      "Apply online via the Nikon Scholarship portal during the open cycle",
      "Upload proof of enrollment in an accredited photography / visual arts program",
      "Submit family income documentation and creative photography portfolio",
      "Jury evaluates need and creative aptitude followed by telephonic interview"
    ]
  }
  ,
  {
    id: "oaknorth-stem-scholarship",
    name: "OakNorth STEM Scholarship Program",
    provider: "OakNorth India CSR",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 60,
    maxIncome: 600000,
    gender: "girl",
    states: ["Delhi","DL","Other"],
    amount: "Fixed scholarship grant of ₹30,000 for women pursuing undergraduate STEM degrees",
    deadline: "31 Jan",
    documents: ["Class 12 marksheet showing minimum 60% aggregate marks","Domicile / current enrollment proof in Haryana, Uttarakhand, or Delhi-NCR STEM college","Family income proof showing total annual income ≤ ₹6,00,000","College fee receipt and bonafide certificate","Aadhaar card and bank account details"],
    steps: [
      "Complete online application on the OakNorth STEM Scholarship portal",
      "Upload Class 12 marksheet, college admission proof, and income certificate",
      "Shortlisted women STEM applicants undergo telephonic screening interview",
      "Selected scholars receive direct reimbursement towards STEM tuition expenses"
    ]
  }
  ,
  {
    id: "idfc-first-bank-mba-scholarship",
    name: "IDFC FIRST Bank MBA Scholarship",
    provider: "IDFC FIRST Bank",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 600000,
    gender: "any",
    states: "all",
    amount: "₹2,00,000 across 2 years (₹1,00,000 per year) towards full-time MBA tuition",
    deadline: "31 Aug",
    documents: ["Admission offer letter for 1st year of 2-year full-time MBA at a partner B-school","Graduation marksheets and entrance exam scorecard (CAT / XAT / NMAT / SNAP)","Family income certificate / ITR confirming gross household income ≤ ₹6,00,000","College tuition fee structure and receipt","PAN card, Aadhaar card, and bank passbook copy"],
    steps: [
      "Verify that your MBA institution is listed among IDFC FIRST Bank partner B-schools",
      "Register and submit the online scholarship application form",
      "Upload admission offer, graduation transcripts, and income verification documents",
      "Shortlisted MBA students undergo document validation and selection review"
    ]
  }
  ,
  {
    id: "marubeni-india-merit-cum-means",
    name: "Marubeni India Meritorious Scholarship",
    provider: "Marubeni India Private Limited",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 75,
    maxIncome: 400000,
    gender: "any",
    states: "all",
    amount: "₹40,000 – ₹50,000 one-time grant for 1st-year full-time undergraduate students",
    deadline: "31 Jan",
    documents: ["Class 12 marksheet demonstrating minimum 75% aggregate marks","Admission letter and current fee receipt for 1st year regular UG course","Family income certificate proving household income ≤ ₹4,00,000 per year","Aadhaar card and student bank passbook copy"],
    steps: [
      "Submit online application on the Marubeni India Meritorious Scholarship portal",
      "Upload attested Class 12 scorecard, college bonafide certificate, and income proof",
      "Shortlisted candidates attend telephonic verification interview",
      "Final awardees receive direct bank transfer towards college fees"
    ]
  }
  ,
  {
    id: "south-indian-bank-scholarship",
    name: "South Indian Bank CSR Scholarship",
    provider: "South Indian Bank",
    type: "both",
    levels: ["ug"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 85,
    maxIncome: 150000,
    gender: "any",
    states: ["Kerala","KL","Tamil Nadu","TN","Karnataka","KA","Andhra Pradesh","AP","Telangana","TG","Maharashtra","MH","Delhi","DL"],
    amount: "Full tuition & hostel/mess fee support for meritorious low-income undergraduates",
    deadline: "31 Dec",
    documents: ["Class 10 and Class 12 marksheets with minimum 85% marks","Proof of admission in government/aided/recognized university undergraduate degree","Family income certificate showing gross annual income below ₹1,50,000","Domicile proof and South Indian Bank savings account details"],
    steps: [
      "Check eligibility notification on the South Indian Bank CSR Scholarship portal",
      "Submit application form with certified marksheets, income certificate, and fee structure",
      "Regional bank committee conducts document verification and family assessment",
      "Selected students receive tuition and hostel fee support until course completion"
    ]
  }
  ,
  {
    id: "tata-trusts-engineering-grant",
    name: "Tata Trusts Means Grant for Engineering & Technical Education",
    provider: "Tata Trusts",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 60,
    maxIncome: 450000,
    gender: "any",
    states: "all",
    amount: "Up to ₹50,000 – ₹1,00,000 per year towards B.E./B.Tech/M.Tech tuition fees",
    deadline: "31 Oct",
    documents: ["Previous semester / academic year marksheets showing consistent academic standing","Current academic year tuition fee receipt and bonafide certificate from engineering college","Family income proof showing household earnings ≤ ₹4,50,000","Cancelled cheque / bank passbook copy and Aadhaar card"],
    steps: [
      "Apply online on the Tata Trusts Education Grants portal during the fall intake window",
      "Select Engineering / Technical College Means Grant category",
      "Upload fee receipts, verified academic transcripts, and income certificate",
      "Trust panel reviews financial need and credits approved tuition support"
    ]
  }
  ,
  {
    id: "savitribai-phule-scholarship-mh",
    name: "Savitribai Phule Scholarship for SC, VJNT & SBC Girl Students",
    provider: "Social Justice & Special Assistance Department, Government of Maharashtra",
    type: "need",
    levels: ["class10","class12"],
    categories: ["sc","obc","nomadic"],
    minScore: 0,
    maxIncome: 0,
    gender: "girl",
    states: ["Maharashtra","MH"],
    amount: "₹600 – ₹1,000 per annum (10 months) directly credited with zero income cap",
    deadline: "31 Mar",
    documents: ["Maharashtra domicile certificate","Caste certificate (SC / VJNT / SBC) issued by Maharashtra revenue authority","School enrollment / bonafide certificate for Classes 5 to 10 (extended to higher secondary)","Aadhaar card linked with student bank account"],
    steps: [
      "Register on the Maharashtra MahaDBT 2.0 portal (mahadbt.maharashtra.gov.in)",
      "School Headmaster / Principal enters and verifies eligible girl student details",
      "Link student Aadhaar number to an active bank account for DBT seeding",
      "Social Welfare Department verifies and disburses monthly installments"
    ]
  }
  ,
  {
    id: "kanyashree-prakalpa-k3-wb",
    name: "Kanyashree Prakalpa (K3) Postgraduate Scholarship",
    provider: "Department of Higher Education, Government of West Bengal",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 45,
    maxIncome: 0,
    gender: "girl",
    states: ["West Bengal","WB"],
    amount: "₹2,000/month (Arts/Commerce) to ₹2,500/month (Science) for full-time postgraduate study",
    deadline: "Rolling / State cycle",
    documents: ["Existing Kanyashree K2 unique ID or West Bengal domicile proof","Undergraduate degree final marksheet with minimum 45% aggregate marks","Admission proof in regular full-time Postgraduate course at a West Bengal university","Unmarried status self-declaration and Aadhaar-linked bank passbook copy"],
    steps: [
      "Ensure valid K2 ID or apply through the West Bengal SVMCM/K3 online portal",
      "Fill personal, undergraduate academic, and postgraduate enrollment details",
      "Upload graduation marksheet, university admission receipt, and bank passbook",
      "Head of Department / University verifies records for monthly DBT release"
    ]
  }
  ,
  {
    id: "cm-super-75-jk-scholarship",
    name: "Chief Minister's Super-75 Scholarship Scheme (Jammu & Kashmir)",
    provider: "Higher Education Department, Government of Jammu & Kashmir",
    type: "both",
    levels: ["ug","pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 600000,
    gender: "girl",
    states: ["JK","LA","Other"],
    amount: "Up to ₹1,00,000 per year covering tuition, hostel, and books for top-ranked J&K girls",
    deadline: "28 Feb",
    documents: ["Jammu & Kashmir domicile certificate","Class 12 / Graduation marksheets and national entrance rank card (NEET / JEE / GATE / NET)","Family income certificate showing income below ₹6,00,000","Admission proof in Medicine, Engineering, Nursing, MBA, or IT"],
    steps: [
      "Apply online through the J&K Higher Education / Mission Youth scholarship portal",
      "Upload J&K domicile certificate, entrance rank scorecard, and fee structure",
      "State screening committee ranks meritorious applicants from economically weaker sections",
      "Selected Super-75 women scholars receive annual grant directly to cover educational expenses"
    ]
  }
  ,
  {
    id: "maharashtra-ebc-class11-12",
    name: "Maharashtra Merit Scholarship for Economically Backward Class Students (Class XI–XII)",
    provider: "Directorate of Higher Education (DHE), Government of Maharashtra",
    type: "both",
    levels: ["class12"],
    categories: ["general","ews"],
    minScore: 50,
    maxIncome: 800000,
    gender: "any",
    states: ["Maharashtra","MH"],
    amount: "₹800 – ₹1,600 per year based on hosteller / day-scholar status and gender",
    deadline: "31 Mar",
    documents: ["SSC (Class 10) marksheet showing minimum 50% marks passed in first attempt","Maharashtra domicile certificate","Junior college bonafide certificate for Class XI or Class XII","Income certificate / EWS eligibility declaration and Aadhaar card"],
    steps: [
      "Log in to the MahaDBT 2.0 portal (mahadbt.maharashtra.gov.in) using Aadhaar profile",
      "Select 'Merit Scholarships for Economically Backward Class Students' under DHE",
      "Upload Class 10 marksheet, junior college enrollment proof, and hostel status (if applicable)",
      "College clerk verifies and forwards application to DHE for DBT disbursement"
    ]
  }
  ,
  {
    id: "bihar-post-matric-sc-st",
    name: "Bihar Post-Matric Scholarship for SC & ST Students",
    provider: "SC & ST Welfare Department, Government of Bihar",
    type: "need",
    levels: ["class12","ug","pg","diploma"],
    categories: ["sc","st"],
    minScore: 0,
    maxIncome: 300000,
    gender: "any",
    states: ["Bihar","BR"],
    amount: "Full compulsory course fees reimbursement + annual maintenance allowance",
    deadline: "30 Sep",
    documents: ["Bihar residential/domicile certificate","SC or ST Caste Certificate issued by competent revenue officer","Family income certificate (≤ ₹3,00,000)","College bonafide certificate and official fee structure receipt","Aadhaar-seeded student bank passbook copy"],
    steps: [
      "Register on the Bihar SC/ST Post-Matric Scholarship portal (scstpmsonline.bihar.gov.in)",
      "Complete personal profile, Aadhaar authentication, and bank account verification",
      "Upload caste certificate, income certificate, bonafide, and fee receipt",
      "Institution and District Welfare Officer approve application for direct DBT credit"
    ]
  }
  ,
  {
    id: "nsp-post-matric-sc",
    name: "Post-Matric Scholarship for SC Students (National Scholarship Portal)",
    provider: "Ministry of Social Justice & Empowerment (National Scholarship Portal)",
    type: "need",
    levels: ["class12","ug","pg","diploma"],
    categories: ["sc"],
    minScore: 0,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "Compulsory non-refundable tuition fees + academic allowance (₹2,500 – ₹13,500/year)",
    deadline: "30 Nov",
    documents: ["Scheduled Caste (SC) certificate issued by competent authority","Annual family income certificate showing household income ≤ ₹2,50,000","Previous qualifying exam marksheet and current college fee receipt","NSP One-Time Registration (OTR) ID and Aadhaar-seeded bank account"],
    steps: [
      "Complete NSP One-Time Registration (OTR) on scholarships.gov.in",
      "Select Post-Matric Scholarship for SC Students under your state/central portal",
      "Upload caste certificate, income proof, and institutional bonafide document",
      "Verify through college nodal officer and track PFMS DBT disbursement"
    ]
  }
  ,
  {
    id: "pm-yasasvi-top-class-college",
    name: "PM YASASVI Top Class Education in College for OBC, EBC & DNT Students",
    provider: "Ministry of Social Justice & Empowerment (MSJE)",
    type: "both",
    levels: ["ug","pg"],
    categories: ["obc","ebc","nomadic"],
    minScore: 60,
    maxIncome: 250000,
    gender: "any",
    states: "all",
    amount: "Full tuition fee (up to ₹2,00,000/yr) + ₹3,000/mo living expenses + ₹5,000 books + ₹45,000 computer grant",
    deadline: "30 Nov",
    documents: ["Admission confirmation in a notified Top-Class institute (IITs, IIMs, NITs, AIIMS, NLUs, etc.)","OBC / EBC / DNT category certificate","Family income certificate proving annual income ≤ ₹2,50,000","Class 12 / Graduation marksheet and institute fee receipt","NSP OTR ID and Aadhaar card"],
    steps: [
      "Confirm your college is listed under MSJE notified Top Class Education institutions",
      "Log in to the National Scholarship Portal (scholarships.gov.in) using OTR ID",
      "Fill PM YASASVI Top Class College application and upload fee receipts and income proof",
      "Institute verifies enrollment and MSJE releases full fee and living allowance via DBT"
    ]
  }
  ,
  {
    id: "ugc-single-girl-child-phd-fellowship",
    name: "UGC Savitribai Jyotirao Phule Fellowship for Single Girl Child (PhD)",
    provider: "University Grants Commission (UGC)",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 55,
    maxIncome: null,
    gender: "girl",
    states: "all",
    amount: "₹37,000/month (JRF, first 2 years) and ₹42,000/month (SRF, remaining tenure) + HRA + contingency",
    deadline: "Rolling / UGC call",
    documents: ["Affidavit on ₹100 non-judicial stamp paper confirming single girl child status of parents","PhD registration / admission confirmation letter in a recognized Indian university","Postgraduate degree marksheets (minimum 55% aggregate)","Research synopsis approved by university research committee","Aadhaar card and bank passbook copy"],
    steps: [
      "Secure full-time PhD admission in a UGC-recognized Indian university/institute",
      "Apply online on the UGC scholarship portal (frg.ugc.ac.in) when SJSGC cycle opens",
      "Upload attested single girl child affidavit, PG transcripts, and research synopsis",
      "Obtain forwarding certificate from university Registrar before final UGC selection"
    ]
  }
  ,
  {
    id: "csir-ugc-net-jrf-fellowship",
    name: "CSIR-UGC NET Junior Research Fellowship (JRF)",
    provider: "Council of Scientific & Industrial Research (CSIR) / NTA",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 55,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹37,000/month (JRF) rising to ₹42,000/month (SRF) + HRA + ₹20,000 annual contingency grant",
    deadline: "15 Jun",
    documents: ["M.Sc / Integrated BS-MS / B.Tech degree certificate with minimum 55% marks (50% SC/ST/OBC-NCL)","Valid CSIR-UGC NET JRF Award Letter issued by CSIR HRDG","PhD enrollment confirmation at a recognized university or CSIR/national research lab","Aadhaar card and bank account details"],
    steps: [
      "Appear for and qualify the biannual Joint CSIR-UGC NET examination in the JRF category",
      "Download the official CSIR JRF Award Letter from the CSIR HRDG portal",
      "Enroll in a PhD program in Chemical, Earth, Life, Mathematical, or Physical Sciences within 2 years",
      "Submit joining report through host university to activate monthly fellowship disbursement"
    ]
  }
  ,
  {
    id: "icmr-jrf-fellowship",
    name: "ICMR Junior Research Fellowship (ICMR-JRF)",
    provider: "Indian Council of Medical Research (ICMR)",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 55,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹37,000/month (JRF) rising to ₹42,000/month (SRF) + HRA + ₹20,000/year contingency grant",
    deadline: "31 Jul",
    documents: ["M.Sc / M.A. degree marksheet in Life Sciences or Social Sciences (minimum 55% aggregate)","ICMR-JRF national entrance examination qualification certificate","PhD registration letter from recognized Indian medical/life science university","Caste/category certificate (if applicable) and Aadhaar card"],
    steps: [
      "Register and appear for the national-level ICMR-JRF examination conducted with PGIMER",
      "Qualify among top biomedical or social sciences merit rankers",
      "Secure PhD enrollment in a recognized research institution within validity period",
      "Submit joining attestation via host supervisor and registrar to initiate monthly stipend"
    ]
  }
  ,
  {
    id: "dst-inspire-phd-fellowship",
    name: "DST INSPIRE Fellowship for Doctoral Research (PhD)",
    provider: "Department of Science & Technology (DST), Govt. of India",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 70,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹37,000/month (JRF) rising to ₹42,000/month (SRF) + HRA + ₹20,000/year research contingency",
    deadline: "30 Sep",
    documents: ["University 1st-rank certificate at PG level (70%+ marks) OR INSPIRE SHE Scholar certificate","Provisional or confirmed full-time PhD admission letter in Basic/Applied Sciences or Engineering","Detailed PhD research proposal endorsed by research supervisor","Endorsement certificate from Host University Registrar and Aadhaar card"],
    steps: [
      "Verify eligibility as an INSPIRE Scholar (70%+ in M.Sc) or university 1st-rank holder in PG STEM",
      "Enroll in a full-time PhD program at a recognized Indian university or institute",
      "Apply online on the DST INSPIRE portal (online-inspire.gov.in) with research synopsis",
      "DST expert panel evaluates proposal and releases 5-year doctoral fellowship award"
    ]
  }
  ,
  {
    id: "pmrf-research-fellowship",
    name: "Prime Minister's Research Fellowship (PMRF)",
    provider: "Ministry of Education, Government of India",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: null,
    gender: "any",
    states: "all",
    amount: "₹70,000 – ₹80,000/month stipend + ₹2,00,000/year research contingency grant for 5 years",
    deadline: "Rolling / Institute nomination",
    documents: ["B.Tech/M.Tech/M.Sc transcripts with minimum 8.0 CGPA (or lateral entry PhD progress report)","GATE score (if applicable under direct entry channel) and strong research publications","Statement of research purpose and two letters of academic recommendation","Official nomination from host PMRF-granting institution (IISc, IITs, NITs, IISERs, IIITs)"],
    steps: [
      "Apply for PhD admission at a PMRF-granting institute (IITs, IISc, IISERs, top NITs/IIITs)",
      "Gain institutional nomination via Direct Entry or Lateral Entry channel during semester call",
      "Submit research abstract, academic transcripts, and recommendation letters to PMRF portal",
      "National PMRF Discipline Committee evaluates academic rigor and grants fellowship"
    ]
  }
  ,
  {
    id: "fulbright-nehru-doctoral-research",
    name: "Fulbright-Nehru Doctoral Research Fellowships",
    provider: "United States-India Educational Foundation (USIEF)",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "J-1 visa support + monthly US living stipend + round-trip economy airfare + health coverage + affiliation fees",
    deadline: "01 Jul",
    documents: ["Proof of PhD registration at an Indian institution and supervisor endorsement","Detailed pre-doctoral research proposal (6–9 months research plan in the USA)","Invitation letter from a US host university (recommended)","Three confidential letters of academic reference and employer NOC (if employed)","Valid Indian passport and academic transcripts"],
    steps: [
      "Review USIEF priority research fields and confirm PhD registration date eligibility",
      "Complete online application on the USIEF Embark portal with detailed research methodology",
      "Submit PhD supervisor endorsement and three referee recommendations before July deadline",
      "Shortlisted scholars attend national interviews in New Delhi for final USIEF selection"
    ]
  }
  ,
  {
    id: "daad-epos-scholarship",
    name: "DAAD EPOS Development-Related Postgraduate Scholarship",
    provider: "German Academic Exchange Service (DAAD)",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly stipend of €934 (Master's) or €1,300 (PhD) + travel allowance + health insurance + rent subsidy",
    deadline: "30 Sep",
    documents: ["Completed DAAD EPOS application form and Europass curriculum vitae (CV)","Bachelor's/Master's degree certificate and academic transcripts (normally upper third of class)","Proof of at least 2 years of relevant professional/development work experience","Letter of motivation referencing current occupation and development impact","Employer reference letters and English/German proficiency certificates"],
    steps: [
      "Choose up to three eligible development-related postgraduate courses from the official DAAD EPOS list",
      "Prepare Europass CV, motivation letter, and verified work experience certificates",
      "Submit complete application directly to the respective German university course coordinator",
      "University selection boards nominate top candidates to DAAD for final funding approval"
    ]
  }
  ,
  {
    id: "commonwealth-masters-scholarship-uk",
    name: "Commonwealth Master's Scholarship (UK)",
    provider: "Commonwealth Scholarship Commission (CSC) & Ministry of Education, India",
    type: "both",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 60,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% UK tuition fees + £1,378–£1,690/month living stipend + warm clothing grant + round-trip airfare",
    deadline: "15 Oct",
    documents: ["Undergraduate honors degree transcript (minimum 60% / 2:1 equivalent)","Development impact statement addressing global Sustainable Development Goals","Two academic/professional reference letters submitted online","Proof of Indian citizenship (Indian Passport) and financial need statement","Applications/offers for eligible 1-year taught Master's courses in participating UK universities"],
    steps: [
      "Apply simultaneously on both the CSC Electronic Application System (EAS) and India's Ministry of Education SAKSHAT portal",
      "Select up to three UK partner institutions and relevant development-aligned Master's programs",
      "Ministry of Education India shortlists and nominates top applicants to CSC UK",
      "CSC technical panel evaluates development impact and academic merit to award full scholarships"
    ]
  }
  ,
  {
    id: "france-excellence-eiffel-scholarship",
    name: "France Excellence Eiffel Scholarship Program",
    provider: "French Ministry for Europe and Foreign Affairs / Campus France",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 80,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly allowance of €1,181 (Master's) or €1,800 (PhD) + international return flight + social security",
    deadline: "08 Jan",
    documents: ["Nomination submitted exclusively by a French higher education institution","Official undergraduate/postgraduate transcripts and academic excellence ranking","Professional career project statement and research plan (for PhD)","Language proficiency proof (English or French) and valid Indian passport"],
    steps: [
      "Apply directly to French universities for admission in priority fields (Science, Economics, Law, Engineering)",
      "Request the French university international office to nominate your profile for the Eiffel Scholarship",
      "Collaborate with host institution to finalize the Campus France Eiffel dossier",
      "Campus France national selection committee publishes laureate results in April"
    ]
  }
  ,
  {
    id: "inlaks-shivdasani-scholarship",
    name: "Inlaks Shivdasani Foundation Scholarship",
    provider: "Inlaks Shivdasani Foundation",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Up to US$100,000 covering full tuition, living expenses, one-way travel, and health allowance",
    deadline: "31 Mar",
    documents: ["Confirmed admission offer from a top-ranked university in the US, UK, or Europe","Undergraduate/postgraduate degree transcripts (Indian resident under 30 years of age)","Two confidential letters of academic recommendation","Portfolio / writing sample (for Arts, Architecture, Film, Humanities) and valid passport"],
    steps: [
      "Secure admission to a top overseas Master's, MPhil, or Doctoral program (excluding MBA/Engineering UG)",
      "Submit online Inlaks application dossier with admission offer and referee details by March",
      "Shortlisted applicants attend preliminary online interview with subject specialists",
      "Finalists appear before the Inlaks final interview board in May"
    ]
  }
  ,
  {
    id: "felix-scholarship-uk",
    name: "Felix Scholarship for Postgraduate Study in the UK",
    provider: "Felix Scholarship Trust (Oxford, Reading & SOAS)",
    type: "both",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% UK tuition fees + ~£18,000/year living stipend + return economy airfare",
    deadline: "31 Jan",
    documents: ["Application for full-time postgraduate degree at Oxford, Reading, or SOAS University of London","First-class undergraduate degree certificate from a recognized Indian university","Financial need declaration and supporting family income details (under age 30)","Two academic reference letters and valid Indian passport"],
    steps: [
      "Apply for graduate admission to University of Oxford, University of Reading, or SOAS by January deadline",
      "Indicate interest in Felix Scholarship (automatic at Oxford; separate form at Reading/SOAS)",
      "Upload academic transcripts and verified statement of financial need",
      "Shortlisted Indian candidates attend virtual interviews with Felix trustees in spring"
    ]
  }
  ,
  {
    id: "australia-awards-scholarship",
    name: "Australia Awards Scholarships",
    provider: "Department of Foreign Affairs and Trade (DFAT), Government of Australia",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition fees + return airfare + establishment allowance + fortnightly living stipend + health cover",
    deadline: "30 Apr",
    documents: ["Certified bachelor's/master's academic transcripts and degree diplomas","Proof of relevant work experience and development leadership impact","Two referee reports (academic and employment) and IELTS/TOEFL scorecard","Valid Indian passport and citizenship proof"],
    steps: [
      "Check country eligibility and priority development fields on the DFAT Australia Awards page",
      "Register and submit complete application via the Online Australia Scholarships Information System (OASIS)",
      "Shortlisted applicants undergo panel interview assessing academic competence and leadership impact",
      "Selected awardees receive full Australian university placement and pre-departure briefing"
    ]
  }
  ,
  {
    id: "orange-knowledge-programme-nl",
    name: "Orange Knowledge Programme & NL Scholarship (Netherlands)",
    provider: "Nuffic / Dutch Ministry of Foreign Affairs & Education",
    type: "merit",
    levels: ["pg"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Full tuition, visa & living allowance (OKP) or €5,000 initial study grant (NL Scholarship)",
    deadline: "31 Mar",
    documents: ["Admission offer or application to a participating Dutch research/applied sciences university","Academic transcripts and motivational letter","Employer statement / work experience verification (required for OKP short/Master tracks)","Valid Indian passport and English proficiency scorecard"],
    steps: [
      "Verify participating Dutch university and eligible Master's / short-course program via Study in NL",
      "Apply for academic admission and request NL / Nuffic scholarship nomination before institutional deadline",
      "Submit employer endorsement and motivation dossier via Dutch institution portal",
      "Dutch institutions and Nuffic announce selected international scholars in May"
    ]
  }
  ,
  {
    id: "aga-khan-foundation-scholarship",
    name: "Aga Khan Foundation International Scholarship Programme",
    provider: "Aga Khan Foundation (AKF)",
    type: "both",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews","minority"],
    minScore: 70,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "50% non-repayable grant + 50% interest-free loan covering tuition and living costs",
    deadline: "31 Mar",
    documents: ["Admission letter to a reputable postgraduate institution (Master's preferred, PhD considered)","Detailed family financial statement showing inability to self-fund postgraduate study","Undergraduate academic transcripts, CV, and personal statement of career goals","Two academic/professional recommendation letters and valid passport"],
    steps: [
      "Obtain official application form from the Aga Khan Foundation India office / local AKDN agency",
      "Complete comprehensive academic and family financial assessment dossier",
      "Submit completed application package to local AKF office before March 31 deadline",
      "Shortlisted candidates undergo local and international committee interviews in June/July"
    ]
  }
  ,
  {
    id: "turkiye-research-scholarship",
    name: "Türkiye Scholarships – Research Scholarship",
    provider: "Presidency for Turks Abroad and Related Communities (YTB), Türkiye",
    type: "merit",
    levels: ["phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "Monthly research stipend of TRY 37,000 for 3 to 12 months of collaborative research in Türkiye",
    deadline: "31 Mar (Quarterly cycles)",
    documents: ["PhD enrollment (dissertation stage) or PhD completion certificate","Official acceptance/invitation letter from a host Turkish university faculty member","Detailed collaborative research proposal and academic CV with publications","Academic transcripts and valid Indian passport"],
    steps: [
      "Secure a formal host research invitation from a Turkish university professor",
      "Register on the Türkiye Scholarships portal (tbbs.turkiyeburslari.gov.tr) during quarterly window",
      "Upload research proposal, host invitation, PhD records, and academic CV",
      "YTB evaluation board reviews research feasibility and notifies selected researchers"
    ]
  }
  ,
  {
    id: "mext-japan-university-recommendation",
    name: "Japanese Government (MEXT) University-Recommended Research Scholarship",
    provider: "Ministry of Education, Culture, Sports, Science and Technology (MEXT), Japan",
    type: "merit",
    levels: ["pg","phd"],
    categories: ["general","obc","sc","st","ews"],
    minScore: 75,
    maxIncome: 0,
    gender: "any",
    states: "all",
    amount: "100% tuition exemption + ¥143,000–¥145,000/month stipend + round-trip international airfare",
    deadline: "30 Apr",
    documents: ["Application for graduate admission and MEXT nomination at a participating Japanese university","Detailed Field of Study and Research Plan for Master's or Doctoral research","Certified bachelor's/master's transcripts showing top-25% academic standing","Recommendation letter addressed to the Japanese University President and valid passport"],
    steps: [
      "Contact a prospective academic supervisor at a Japanese university participating in MEXT University Recommendation",
      "Apply directly to the Japanese university graduate school requesting MEXT nomination",
      "University selection committee interviews applicants and forwards top nominees to MEXT Tokyo",
      "MEXT announces final scholarship confirmation ahead of September/October Japanese academic intake"
    ]
  }
];

/* deadline dates (ISO) for the urgency radar — kept separate from the
   display-friendly `deadline` string above so the radar can compute
   real day-counts without reparsing free text. */
const DEADLINE_INFO = {
  "nsp-pre-matric-sc":        { date: "2026-10-31" },
  "nsp-post-matric-st":       { date: "2026-11-30" },
  "ews-central-sector":       { date: "2026-10-15" },
  "obc-post-matric":          { date: "2026-11-20" },
  "minority-merit-cum-means": { date: "2026-11-30" },
  "pragati-girls-technical":  { date: "2026-12-31" },
  "inspire-scheme":           { date: "2026-09-15" },
  "state-topper-up":          { date: "2026-09-05" },
  "maharashtra-ews-fee":      { rolling: true },
  "kvpy-fellowship":          { date: "2026-09-01" },
  "dhfl-need-based-ug":       { date: "2026-10-01" },
  "girl-child-diploma":       { date: "2026-10-20" },
  "phd-jrf-ugc":              { rolling: true },
  "pm-usp-higher-ed":         { date: "2027-01-15" },
  "dbt-jrf-biotech":          { date: "2027-02-28" },
  "pm-yasasvi-scheme":          { date: "2026-12-15" },
  "mp-medhavi-scheme": { date: "2026-11-30" },
  "aicte-saksham-pwd":         { date: "2026-11-30" },
  "nsp-minority-postmatric":   { date: "2026-10-31" },
  "begum-hazrat-mahal":        { date: "2026-09-30" },
  "ishan-uday-ner":            { date: "2026-09-30" },
  "swami-vivekananda-wb":      { date: "2026-10-31" },
  "bihar-post-matric-bc-ebc": { date: "2026-11-30" },
  "up-dashmottar-scholarship": { date: "2026-12-10" },
  "karnataka-vidyasiri-epass": { date: "2026-12-25" },
  "rajasthan-uttar-matric-scheme": { date: "2026-12-31" },
  "tn-uzhavar-pathukappu-scholarship": { date: "2027-01-15" },
  "kerala-vidyakiranam-differently-abled": { date: "2027-01-20" },
  "nmms-national-means-merit": { date: "2026-12-15" },
  "top-class-sc-education": { date: "2026-12-31" },
  "top-class-st-education": { date: "2026-12-31" },
  "aicte-swanath-scheme": { date: "2026-11-30" },
  "reliance-foundation-ug-scholarship": { date: "2026-10-15" },
  "hdfc-parivartan-ecss": { date: "2026-12-31" },
  "pmss-capf-assam-rifles": { date: "2026-12-31" },
  "odisha-post-matric-scholarship": { date: "2027-01-31" },
  "wb-aikyashree-scholarship": { date: "2027-01-15" },
  "telangana-epass-postmatric": { date: "2027-01-31" },
  "maharashtra-rajarshi-shahu-fee": { date: "2027-01-31" },
  "pmsss-jk-ladakh": { date: "2026-12-15" },
  "nec-merit-scholarship-ner": { date: "2026-12-31" },
  "ugc-national-pg-scholarship": { date: "2026-12-31" },
  "tata-scholarship-cornell": { date: "2026-11-01" },
  "pmss-railways-scheme": { date: "2026-12-31" },
  "chevening-uk-scholarship": { date: "2026-11-05" },
  "maharashtra-eklavya-scholarship": { date: "2027-01-31" },
  "next-genius-ug-scholarship": { date: "2026-10-15" },
  "fulbright-nehru-masters-fellowship": { date: "2027-05-15" },
  "mext-japan-government-scholarship": { date: "2027-05-25" },
  "erasmus-mundus-joint-masters": { date: "2027-01-15" },
  "karnataka-ssp-postmatric": { date: "2027-01-15" },
  "commonwealth-shared-scholarship": { date: "2026-12-12" },
  "mpower-global-citizen-scholarship": { date: "2027-01-31" },
  "turkiye-burslari-scholarship": { date: "2027-02-20" },
  "pearson-scholarship-utoronto": { date: "2027-01-15" },
  "ubc-karen-mckellin-award": { date: "2026-11-15" },
  "ucd-global-excellence-ireland": { date: "2027-02-28" },
  "robertson-scholars-leadership": { date: "2026-11-15" },
  "morehead-cain-scholarship": { date: "2026-10-15" },
  "wells-scholars-program-iu": { date: "2026-11-01" },
  "regents-chancellor-scholarship-berkeley": { date: "2026-11-30" },
  "cornelius-vanderbilt-scholarship": { date: "2026-12-01" },
  "usc-trustee-scholarship": { date: "2026-12-01" },
  "provost-scholarship-uiuc": { date: "2026-11-01" },
  "belk-scholar-davidson": { date: "2026-11-15" },
  "jefferson-scholars-uva": { date: "2026-11-15" },
  "stamps-scholar-notre-dame": { date: "2026-11-01" },
  "bu-trustee-scholarship": { date: "2026-12-01" },
  "vv-giri-global-scholarship": { date: "2027-02-28" },
  "mpower-women-in-stem": { date: "2026-08-31" },
  "stantec-future-leaders": { date: "2026-10-15" },
  "hult-global-scholar-grant": { date: "2027-05-01" },
  "nyit-international-leadership": { date: "2027-04-17" },
  "stamps-scholar-miami": { date: "2026-11-01" },
  "emory-scholars-program": { date: "2026-11-15" },
  "mcdermott-scholar-ut-dallas": { date: "2026-12-01" },
  "fordham-presidential-scholarship": { date: "2026-11-01" },
  "stamps-scholar-virginia-tech": { date: "2027-01-10" },
  "ub-presidential-scholarship": { date: "2027-01-09" },
  "ugc-single-girl-child-pg": { date: "2026-12-31" },
  "odisha-ebc-sebc-state": { date: "2027-01-15" },
  "maharashtra-open-merit-ug": { date: "2026-12-31" },
  "pre-matric-minority-scheme": { date: "2026-11-30" },
  "jn-tata-endowment-loan-scholarship": { date: "2027-03-21" },
  "narotam-sekhsaria-pg-scholarship": { date: "2027-03-15" },
  "sbi-youth-for-india-fellowship": { date: "2027-04-30" },
  "loreal-india-women-in-science": { date: "2027-01-07" },
  "kotak-kanya-scholarship": { date: "2027-09-30" },
  "rolls-royce-unnati-stem": { date: "2027-08-31" },
  "ongc-merit-scholarship-sc-st": { date: "2027-01-15" },
  "lic-golden-jubilee-scholarship": { date: "2026-12-22" },
  "sbif-asha-scholarship": { date: "2026-11-30" },
  "siemens-engineering-scholarship": { date: "2026-10-20" },
  "legrand-empowering-scholarship": { date: "2027-08-31" },
  "sitaram-jindal-foundation-scheme": { date: "2026-12-31" },
  "federal-bank-hormis-memorial": { date: "2026-12-15" },
  "keep-india-smiling-foundational": { date: "2027-01-31" },
  "santoor-scholarship-girls": { date: "2026-10-15" },
  "miami-presidential-fellows": { date: "2026-12-01" },
  "marquette-global-scholar": { date: "2027-02-01" },
  "utoronto-international-scholar": { date: "2027-01-15" },
  "aryabhata-science-ucd": { date: "2027-02-28" },
  "pedro-zamora-young-leaders": { date: "2027-07-15" },
  "educations-com-study-bachelor-usa": { date: "2027-06-30" },
  "teach-for-india-fellowship": { date: "2027-03-15" },
  "tata-trusts-medical-healthcare": { date: "2026-10-31" },
  "schaeffler-india-hope-engineering": { date: "2027-09-15" },
  "vivo-for-education-scholarship": { date: "2026-11-20" },
  "daad-wise-research-internship": { date: "2026-11-01" },
  "swiss-government-excellence-scholarship": { date: "2026-11-12" },
  "charpak-master-scholarship-france": { date: "2027-03-20" },
  "singapore-international-graduate-award": { date: "2026-12-01" },
  "hong-kong-phd-fellowship-scheme": { date: "2026-12-01" },
  "monash-international-leadership-scholarship": { date: "2027-01-15" },
  "aditya-birla-scholarship-programme": { date: "2027-08-15" },
  "op-jindal-engineering-management": { date: "2027-08-25" },
  "dr-reddy-sashakt-scholarship": { date: "2026-11-30" },
  "medha-britti-puraskar-odisha": { date: "2026-12-31" },
  "kind-circle-merit-scholarship": { date: "2026-12-31" },
  "tata-housing-wings-scholarship": { date: "2027-01-15" },
  "mukhymantri-yuva-swavalamban-gujarat": { date: "2026-12-31" },
  "jagananna-vidya-deevena-ap": { date: "2027-01-31" },
  "kerala-suvarna-jubilee-scholarship": { date: "2026-12-31" },
  "aditya-birla-capital-scholarship": { date: "2027-09-30" },
  "swami-dayanand-merit-scholarship": { date: "2027-12-31" },
  "panasonic-ratti-chhatr-scholarship": { date: "2027-08-31" },
  "ficci-flo-scholarship": { rolling: true },
  "ongc-scholarship-obc-ews": { date: "2027-01-15" },
  "lic-hfl-vidyadhan-scholarship": { date: "2027-09-30" },
  "nikon-scholarship-program": { date: "2027-12-31" },
  "oaknorth-stem-scholarship": { date: "2027-01-31" },
  "idfc-first-bank-mba-scholarship": { date: "2027-08-31" },
  "marubeni-india-merit-cum-means": { date: "2027-01-31" },
  "south-indian-bank-scholarship": { date: "2027-12-31" },
  "tata-trusts-engineering-grant": { date: "2027-10-31" },
  "savitribai-phule-scholarship-mh": { date: "2027-03-31" },
  "kanyashree-prakalpa-k3-wb": { rolling: true },
  "cm-super-75-jk-scholarship": { date: "2027-02-28" },
  "maharashtra-ebc-class11-12": { date: "2027-03-31" },
  "bihar-post-matric-sc-st": { date: "2027-09-30" },
  "nsp-post-matric-sc": { date: "2027-11-30" },
  "pm-yasasvi-top-class-college": { date: "2027-11-30" },
  "ugc-single-girl-child-phd-fellowship": { rolling: true },
  "csir-ugc-net-jrf-fellowship": { date: "2027-06-15" },
  "icmr-jrf-fellowship": { date: "2027-07-31" },
  "dst-inspire-phd-fellowship": { date: "2027-09-30" },
  "pmrf-research-fellowship": { rolling: true },
  "fulbright-nehru-doctoral-research": { date: "2027-07-01" },
  "daad-epos-scholarship": { date: "2027-09-30" },
  "commonwealth-masters-scholarship-uk": { date: "2027-10-15" },
  "france-excellence-eiffel-scholarship": { date: "2027-01-08" },
  "inlaks-shivdasani-scholarship": { date: "2027-03-31" },
  "felix-scholarship-uk": { date: "2027-01-31" },
  "australia-awards-scholarship": { date: "2027-04-30" },
  "orange-knowledge-programme-nl": { date: "2027-03-31" },
  "aga-khan-foundation-scholarship": { date: "2027-03-31" },
  "turkiye-research-scholarship": { date: "2027-03-31" },
  "mext-japan-university-recommendation": { date: "2027-04-30" },
};
SCHOLARSHIPS.forEach(s => {
  const info = DEADLINE_INFO[s.id] || {};
  s.deadlineDate = info.date || null;
  s.rolling = !!info.rolling;
});

/* =========================================================
   DEADLINE RADAR — urgency classification + rendering
   ========================================================= */
const DAY_MS = 86400000;

function getUrgency(s){
  if (s.rolling) return { level: "rolling", label: "Rolling / ongoing", days: null };
  const deadline = new Date(s.deadlineDate + "T23:59:59");
  const days = Math.ceil((deadline - new Date()) / DAY_MS);
  if (days < 0) return { level: "red", label: "Closed for this cycle", days };
  if (days <= 14) return { level: "red", label: `${days} day${days === 1 ? "" : "s"} left`, days };
  if (days <= 60) return { level: "yellow", label: `${days} days left`, days };
  return { level: "green", label: `${days} days left`, days };
}

function renderRadar(){
  const track = document.getElementById("radarTrack");
  if (!track) return;
  const sorted = [...SCHOLARSHIPS].sort((a, b) => {
    const da = getUrgency(a).days;
    const db = getUrgency(b).days;
    return (da === null ? Infinity : da) - (db === null ? Infinity : db);
  });
  track.innerHTML = sorted.map(s => {
    const u = getUrgency(s);
    return `
      <div class="radar-card ${u.level}" data-id="${s.id}" role="button" tabindex="0">
        <div class="radar-card-name">${s.name}</div>
        <div class="radar-card-days ${u.level}">${u.label}</div>
      </div>`;
  }).join("");
  track.querySelectorAll(".radar-card").forEach(card => {
    card.addEventListener("click", () => openModal(card.dataset.id));
    card.addEventListener("keydown", (e) => { if (e.key === "Enter") openModal(card.dataset.id); });
  });
}

/* =========================================================
   FILTER MATCHING
   ========================================================= */
function scholarshipMatches(s, u){
  if (!s.levels.includes(u.level)) return false;
  if (!s.categories.includes(u.category)) return false;

  if (u.type !== "either" && s.type !== "both" && s.type !== u.type) return false;

  if (s.minScore && u.score < s.minScore) return false;

  if ((s.type === "need" || s.type === "both") && s.maxIncome != null && u.income > s.maxIncome) return false;

  if (s.gender !== "any" && u.gender !== "any" && s.gender !== u.gender) return false;

  if (s.states !== "all" && u.state !== "all" && !s.states.includes(u.state)) return false;

  return true;
}

const typeLabel = { merit: "Merit-based", need: "Need-based", both: "Merit or need-based" };
const levelLabel = { class10: "Class 10", class12: "Class 12", ug: "Undergraduate", pg: "Postgraduate", phd: "PhD", diploma: "Diploma / ITI" };

function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
}

/* =========================================================
   EXPLAINABLE AI — "why this matched you"
   ========================================================= */
function explainMatch(s, u){
  const reasons = [];
  reasons.push(`You're at ${levelLabel[u.level]} level, which this scheme covers.`);
  reasons.push(`Your category (${u.category.toUpperCase()}) is on its accepted list.`);
  if (s.minScore > 0){
    reasons.push(`Your score of ${u.score}% clears its ${s.minScore}% minimum.`);
  } else {
    reasons.push(`It has no minimum score requirement.`);
  }
  if ((s.type === "need" || s.type === "both") && s.maxIncome != null){
    reasons.push(`Your family income (₹${u.income.toLocaleString("en-IN")}) is within its ₹${s.maxIncome.toLocaleString("en-IN")} cap.`);
  } else if (s.type === "merit"){
    reasons.push(`It's purely merit-based, so income isn't a factor.`);
  }
  if (s.gender !== "any"){
    reasons.push(`It's reserved for ${s.gender === "girl" ? "girl students" : "your selected gender"}, which matches.`);
  }
  if (Array.isArray(s.states)){
    reasons.push(`Restricted to ${s.states.join(", ")} — matches your domicile.`);
  } else {
    reasons.push(`Open to applicants from any state.`);
  }
  return reasons;
}

/* =========================================================
   MATCH STRENGTH — a simple transparent heuristic, not a
   guarantee. Rewards margin above the minimum bar, not just
   a pass/fail, so two "eligible" results can be told apart.
   ========================================================= */
function computeMatchStrength(s, u){
  let score = 0;

  if (s.minScore > 0){
    const margin = u.score - s.minScore;
    score += Math.max(6, Math.min(30, 12 + margin));
  } else {
    score += 26;
  }

  if (s.maxIncome != null && (s.type === "need" || s.type === "both")){
    const room = (s.maxIncome - u.income) / s.maxIncome;
    score += Math.max(6, Math.min(30, room * 30));
  } else {
    score += 26;
  }

  score += s.categories.length <= 2 ? 20 : s.categories.length <= 4 ? 15 : 10;
  score += Array.isArray(s.states) ? 20 : 14;

  return Math.max(35, Math.min(98, Math.round(score)));
}

function matchBand(pct){
  if (pct >= 75) return { cls: "", label: "Strong match" };
  if (pct >= 50) return { cls: "medium", label: "Good match" };
  return { cls: "low", label: "Possible match" };
}

const RING_R = 14;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_R;

/* =========================================================
   DOCUMENT INTELLIGENCE — a shared, persisted checklist of
   documents across whatever is currently matched.
   ========================================================= */
const DOC_KEY = "avsar_docs";
let docState = {};
try { docState = JSON.parse(localStorage.getItem(DOC_KEY) || "{}"); } catch (e) { docState = {}; }

function docKeyFor(text){ return text.trim().toLowerCase(); }
function saveDocState(){ try { localStorage.setItem(DOC_KEY, JSON.stringify(docState)); } catch (e) { /* storage unavailable */ } }

function docReadyForScholarship(s){
  const total = s.documents.length;
  const done = s.documents.filter(d => docState[docKeyFor(d)]).length;
  return { done, total };
}

function updateDocProgress(uniqueDocs){
  const total = uniqueDocs.length;
  const done = uniqueDocs.filter(d => docState[docKeyFor(d)]).length;
  const fill = document.getElementById("docProgressFill");
  const label = document.getElementById("docProgressLabel");
  if (fill) fill.style.width = total ? `${(done / total) * 100}%` : "0%";
  if (label) label.textContent = `${done} of ${total} ready`;
}

function updateDocChipsOnCards(matches){
  matches.forEach(s => {
    const chip = document.getElementById(`docchip-${s.id}`);
    if (!chip) return;
    const { done, total } = docReadyForScholarship(s);
    chip.textContent = `Docs ready: ${done}/${total}`;
    chip.classList.toggle("complete", total > 0 && done === total);
  });
}

function renderDocIntel(matches){
  const section = document.getElementById("docIntel");
  if (!section) return;
  if (!matches.length){ section.style.display = "none"; return; }
  section.style.display = "";

  const uniqueDocs = [...new Set(matches.flatMap(s => s.documents))];
  const checklist = document.getElementById("docChecklist");
  checklist.innerHTML = uniqueDocs.map((doc, i) => {
    const key = docKeyFor(doc);
    const checked = !!docState[key];
    return `
      <li class="${checked ? "checked" : ""}">
        <input type="checkbox" id="doc-${i}" data-key="${escapeHtml(key)}" ${checked ? "checked" : ""}>
        <label for="doc-${i}">${escapeHtml(doc)}</label>
      </li>`;
  }).join("");

  checklist.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener("change", () => {
      docState[cb.dataset.key] = cb.checked;
      saveDocState();
      cb.closest("li").classList.toggle("checked", cb.checked);
      updateDocProgress(uniqueDocs);
      updateDocChipsOnCards(matches);
    });
  });

  updateDocProgress(uniqueDocs);
}

/* =========================================================
   OPPORTUNITY GRAPH — illustrative next-step connections
   (internship / job / research) beyond the scholarship itself.
   ========================================================= */
const OPPORTUNITY_SUGGESTIONS = {
  class10: { internship: "Summer STEM camp volunteering", job: "Peer-tutoring (part-time)", research: "School science exhibition project" },
  class12: { internship: "Young Scholars summer internship", job: "Exam-prep content intern", research: "State-level science fair project" },
  ug:      { internship: "Campus ambassador / summer internship", job: "Graduate trainee / junior analyst roles", research: "Undergraduate research assistantship" },
  pg:      { internship: "Industry research internship", job: "Research analyst / associate roles", research: "Postgraduate thesis collaboration" },
  diploma: { internship: "Polytechnic apprenticeship", job: "Junior technician roles", research: "Applied skills project" },
  phd:     { internship: "Visiting / postdoctoral position", job: "Research scientist roles", research: "Peer-reviewed publication or conference" }
};

function buildGraphSVG(centerLabel, opp){
  const cx = 150, cy = 160;
  const nodes = [
    { type: "internship", label: opp.internship, x: 470, y: 60 },
    { type: "job", label: opp.job, x: 470, y: 160 },
    { type: "research", label: opp.research, x: 470, y: 260 }
  ];
  const truncatedCenter = centerLabel.length > 30 ? centerLabel.slice(0, 28) + "…" : centerLabel;

  const edges = nodes.map(n => `<line class="opp-edge" x1="${cx + 60}" y1="${cy}" x2="${n.x - 74}" y2="${n.y}"/>`).join("");
  const nodeEls = nodes.map(n => `
    <g class="opp-node ${n.type}">
      <circle cx="${n.x}" cy="${n.y}" r="7"></circle>
      <text class="opp-type" x="${n.x + 16}" y="${n.y - 6}">${n.type}</text>
      <text class="opp-title" x="${n.x + 16}" y="${n.y + 12}">${escapeHtml(n.label)}</text>
    </g>`).join("");

  return `
    <g class="opp-node-center">
      <circle cx="${cx}" cy="${cy}" r="48"></circle>
      <text x="${cx}" y="${cy - 6}" text-anchor="middle">YOUR</text>
      <text x="${cx}" y="${cy + 10}" text-anchor="middle">MATCH</text>
    </g>
    <text class="opp-graph-caption" x="${cx}" y="${cy + 74}" text-anchor="middle">${escapeHtml(truncatedCenter)}</text>
    ${edges}
    ${nodeEls}
  `;
}

function renderOpportunityGraph(matches, user){
  const section = document.getElementById("oppGraph");
  if (!section) return;
  if (!matches.length){ section.style.display = "none"; return; }
  section.style.display = "";

  const top = matches[0];
  const level = top.levels.includes(user.level) ? user.level : top.levels[0];
  const opp = OPPORTUNITY_SUGGESTIONS[level] || OPPORTUNITY_SUGGESTIONS.ug;
  const svg = document.getElementById("oppGraphSvg");
  svg.innerHTML = buildGraphSVG(top.name, opp);
}

let lastUser = null;

function renderResults(list, user){
  const wrap = document.getElementById("ledgerList");
  wrap.innerHTML = "";

  if (list.length === 0){
    wrap.innerHTML = `<div class="empty-state">No entries match every field exactly. Try widening your income limit or switching "Looking for" to "Either works" — Saathi can also help you double check.</div>`;
    return;
  }

  list.forEach(s => {
    const urgency = getUrgency(s);
    const strengthPct = computeMatchStrength(s, user);
    const band = matchBand(strengthPct);
    const offset = RING_CIRCUMFERENCE * (1 - strengthPct / 100);
    const reasons = explainMatch(s, user);
    const { done, total } = docReadyForScholarship(s);

    const entry = document.createElement("div");
    entry.className = "ledger-entry";
    entry.innerHTML = `
      <span class="eligible-stamp">ELIGIBLE</span>
      <div class="ledger-entry-main">
        <h3>${s.name}</h3>
        <div class="ledger-provider">${s.provider}</div>
        <div class="ledger-tags">
          <span class="tag">${typeLabel[s.type]}</span>
          <span class="tag">${s.levels.map(l => levelLabel[l]).join(", ")}</span>
          <span class="tag">${Array.isArray(s.states) ? s.states.join(", ") : "All-India"}</span>
        </div>
        <div class="match-strength">
          <span class="match-ring">
            <svg width="34" height="34" viewBox="0 0 34 34">
              <circle class="match-ring-track" cx="17" cy="17" r="${RING_R}"></circle>
              <circle class="match-ring-fill ${band.cls}" cx="17" cy="17" r="${RING_R}"
                stroke-dasharray="${RING_CIRCUMFERENCE}" stroke-dashoffset="${offset}"></circle>
            </svg>
          </span>
          <span class="match-label"><strong>${strengthPct}%</strong> ${band.label} · estimate, not a guarantee</span>
        </div>
        <button type="button" class="why-toggle" data-id="${s.id}">Why this matches you ▾</button>
        <ul class="why-list" id="why-${s.id}">
          ${reasons.map(r => `<li>${escapeHtml(r)}</li>`).join("")}
        </ul>
      </div>
      <div class="ledger-entry-side">
        <span class="ledger-amount">${s.amount}</span>
        <span class="ledger-deadline"><span class="radar-dot ${urgency.level}"></span>${s.deadline}</span>
        <span class="doc-ready-chip ${total > 0 && done === total ? "complete" : ""}" id="docchip-${s.id}">Docs ready: ${done}/${total}</span>
        <button class="ledger-view-btn" data-id="${s.id}">View steps →</button>
      </div>
    `;
    wrap.appendChild(entry);
  });

  wrap.querySelectorAll(".ledger-view-btn").forEach(btn => {
    btn.addEventListener("click", () => openModal(btn.dataset.id));
  });

  wrap.querySelectorAll(".why-toggle").forEach(btn => {
    btn.addEventListener("click", () => {
      const list2 = document.getElementById(`why-${btn.dataset.id}`);
      const open = list2.classList.toggle("open");
      btn.textContent = open ? "Why this matches you ▴" : "Why this matches you ▾";
    });
  });
}

/* initial empty prompt */
const ledgerListInit = document.getElementById("ledgerList");
if (ledgerListInit) ledgerListInit.innerHTML =
  `<div class="prompt-state">No matches shown yet — fill the form above and click "Show my matches".</div>`;

/* =========================================================
   FORM HANDLING
   ========================================================= */
const form = document.getElementById("checkerForm");
form?.addEventListener("submit", (e) => {
  e.preventDefault();

  const user = {
    level: document.getElementById("level").value,
    category: document.getElementById("category").value,
    type: form.querySelector('input[name="type"]:checked').value,
    score: Number(document.getElementById("score").value) || 0,
    income: Number(document.getElementById("income").value) || 0,
    gender: document.getElementById("gender").value,
    state: document.getElementById("state").value
  };

  const matches = SCHOLARSHIPS.filter(s => scholarshipMatches(s, user));
  lastUser = user;

  document.getElementById("resultsEyebrow").textContent = `Page 02 — ${matches.length} match${matches.length === 1 ? "" : "es"} found`;
  document.getElementById("resultsTitle").textContent = matches.length
    ? "Here's what you're eligible for right now."
    : "Nothing matched exactly — here's how to widen the search.";

  renderResults(matches, user);
  renderDocIntel(matches);
  renderOpportunityGraph(matches, user);
  document.getElementById("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

/* =========================================================
   VAULT (DIGILOCKER) INTEGRATION FOR SCHOLARSHIP APPLICATIONS
   Connects the scholarship finder directly to the user's
   local browser vault in IndexedDB.
   ========================================================= */
function getVaultFilesFromDB(){
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open("avsar_doc_vault", 1);
      req.onsuccess = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("files")){ resolve([]); return; }
        const tx = db.transaction("files", "readonly");
        const store = tx.objectStore("files");
        const allReq = store.getAll();
        allReq.onsuccess = () => resolve(allReq.result || []);
        allReq.onerror = () => resolve([]);
      };
      req.onerror = () => resolve([]);
    } catch (err) {
      resolve([]);
    }
  });
}

function matchDocRequirement(docName, vaultFiles){
  const clean = docName.toLowerCase();
  for (const f of vaultFiles){
    const fn = f.name.toLowerCase();
    if (clean.includes("income") && fn.includes("income")) return f;
    if (clean.includes("aadhaar") && fn.includes("aadhaar")) return f;
    if (clean.includes("caste") && (fn.includes("caste") || fn.includes("category"))) return f;
    if (clean.includes("tribe") && (fn.includes("st") || fn.includes("tribe"))) return f;
    if (clean.includes("marksheet") && (fn.includes("mark") || fn.includes("score") || fn.includes("10") || fn.includes("12") || fn.includes("degree") || fn.includes("result"))) return f;
    if (clean.includes("passbook") && (fn.includes("passbook") || fn.includes("bank") || fn.includes("account"))) return f;
    if (clean.includes("bonafide") && fn.includes("bonafide")) return f;
    if (clean.includes("ews") && fn.includes("ews")) return f;
    if (clean.includes("domicile") && (fn.includes("domicile") || fn.includes("niwas") || fn.includes("residence"))) return f;
    if (clean.includes("recommendation") && (fn.includes("lor") || fn.includes("recommendation"))) return f;
    if (clean.includes("admission") && (fn.includes("admission") || fn.includes("allotment") || fn.includes("fee"))) return f;
  }
  return null;
}

function downloadApplicationDossier(scholarship, matchedList){
  const currentUser = lastUser || {};
  let loginData = {};
  try { loginData = JSON.parse(localStorage.getItem(LOGIN_KEY) || "{}"); } catch(e){}

  const dossier = {
    dossierTitle: "Avsar Scholarship Application Dossier (DigiLocker Integration)",
    generatedAt: new Date().toISOString(),
    applicant: {
      fullName: loginData.name || "Student Applicant",
      email: loginData.email || "student@example.com",
      authMethod: loginData.authProvider === "gmail" ? "Gmail OTP" : (loginData.authProvider === "google" ? "Google Sign-In" : (loginData.email ? "Passbook" : "Guest")),
      educationStage: levelLabel[currentUser.level] || currentUser.level || "Not specified",
      category: (currentUser.category || "General").toUpperCase(),
      lastExamScore: (currentUser.score || 0) + "%",
      annualFamilyIncome: "₹" + (currentUser.income || 0).toLocaleString("en-IN"),
      gender: currentUser.gender || "Not specified",
      domicileState: currentUser.state || "All-India"
    },
    scholarshipScheme: {
      id: scholarship.id,
      name: scholarship.name,
      provider: scholarship.provider,
      awardAmount: scholarship.amount,
      deadline: scholarship.deadline,
      applicationType: typeLabel[scholarship.type]
    },
    documentChecklistManifest: scholarship.documents.map(d => {
      const match = matchedList.find(m => m.requirement === d);
      return {
        requiredDocument: d,
        statusInVault: match && match.file ? "VERIFIED_IN_VAULT" : "PENDING_UPLOAD",
        attachedVaultFileName: match && match.file ? match.file.name : null,
        fileSize: match && match.file ? match.file.size + " bytes" : null
      };
    }),
    submissionSteps: scholarship.steps,
    verificationNotice: "Documents attached via Avsar Client-Side Vault. Verify final compatibility on official provider portal."
  };

  const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Avsar_Dossier_${scholarship.id}_${(loginData.name || "Applicant").replace(/\s+/g, "_")}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/* =========================================================
   MODAL WITH DIGILOCKER VAULT AUTO-MATCHING
   ========================================================= */
const modalOverlay = document.getElementById("modalOverlay");
const modalBody = document.getElementById("modalBody");

async function openModal(id){
  const s = SCHOLARSHIPS.find(x => x.id === id);
  if (!s) return;

  // Query Vault documents from IndexedDB
  const vaultFiles = await getVaultFilesFromDB();
  const matchedDocs = s.documents.map(d => ({
    requirement: d,
    file: matchDocRequirement(d, vaultFiles)
  }));

  const attachedCount = matchedDocs.filter(m => m.file !== null).length;
  const totalCount = s.documents.length;

  modalBody.innerHTML = `
    <h3 id="modalTitle">${s.name}</h3>
    <div class="modal-provider">${s.provider}</div>
    <div class="modal-meta-row">
      <div class="modal-meta-item"><strong>Amount</strong>${s.amount}</div>
      <div class="modal-meta-item"><strong>Deadline</strong>${s.deadline}</div>
      <div class="modal-meta-item"><strong>Type</strong>${typeLabel[s.type]}</div>
    </div>

    <!-- DigiLocker Vault Status Banner -->
    <div style="background:var(--paper-dim); border:1px solid var(--line-paper); border-radius:8px; padding:16px 20px; margin-bottom:22px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <strong style="font-family:var(--font-mono); font-size:0.75rem; text-transform:uppercase; color:var(--paper-text); letter-spacing:0.04em;">📁 Vault (DigiLocker) Auto-Link Status</strong>
          <p style="margin:4px 0 0; font-size:0.86rem; color:var(--paper-muted);">
            ${attachedCount === totalCount
              ? `<span style="color:var(--marigold-deep); font-weight:600;">✨ All ${totalCount} documents matched & auto-linked from your vault!</span>`
              : `<strong>${attachedCount} of ${totalCount}</strong> documents ready in your vault.`}
          </p>
        </div>
        <a href="documents.html#vault" target="_blank" style="font-family:var(--font-mono); font-size:0.72rem; color:var(--marigold-deep); text-decoration:underline; font-weight:600;">
          Open Vault / Upload ↗
        </a>
      </div>

      <div style="margin-top:14px; display:flex; flex-direction:column; gap:8px;">
        ${matchedDocs.map(m => `
          <div style="display:flex; justify-content:space-between; align-items:center; background:var(--paper); border:1px solid var(--line-paper); border-radius:6px; padding:8px 12px; font-size:0.84rem; color:var(--paper-text);">
            <span><strong>${escapeHtml(m.requirement)}</strong></span>
            ${m.file 
              ? `<span style="font-family:var(--font-mono); font-size:0.72rem; color:var(--marigold-deep); background:rgba(63,191,182,0.18); padding:3px 8px; border-radius:12px;">✓ Auto-Linked: ${escapeHtml(m.file.name)}</span>`
              : `<span style="font-family:var(--font-mono); font-size:0.72rem; color:var(--rose); background:rgba(228,103,91,0.15); padding:3px 8px; border-radius:12px;">⚠️ Not in Vault</span>`}
          </div>
        `).join("")}
      </div>

      <div style="margin-top:16px; display:flex; gap:10px; flex-wrap:wrap;">
        <button id="exportDossierBtn" class="ledger-view-btn" style="background:var(--ink); color:var(--off-white); font-size:0.78rem; padding:10px 18px; border-radius:4px;">
          📦 Export Application Dossier (.json)
        </button>
        <a href="documents.html" target="_blank" class="ledger-view-btn" style="background:transparent; border:1px solid var(--line-paper); color:var(--paper-text); font-size:0.78rem; padding:9px 16px; text-decoration:none; display:inline-block;">
          📖 View Document Steps Guide ↗
        </a>
      </div>
    </div>

    <div class="modal-section">
      <h4>Steps to apply</h4>
      <ol>${s.steps.map(st => `<li>${st}</li>`).join("")}</ol>
    </div>
  `;

  const expBtn = document.getElementById("exportDossierBtn");
  if (expBtn){
    expBtn.addEventListener("click", () => downloadApplicationDossier(s, matchedDocs));
  }

  modalOverlay.classList.add("open");
}

document.getElementById("modalClose")?.addEventListener("click", () => modalOverlay.classList.remove("open"));
modalOverlay?.addEventListener("click", (e) => { if (e.target === modalOverlay) modalOverlay.classList.remove("open"); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") modalOverlay.classList.remove("open"); });

/* =========================================================
   NAV / SCROLL HELPERS
   ========================================================= */
document.querySelectorAll("[data-scroll]").forEach(el => {
  el.addEventListener("click", () => {
    document.getElementById(el.dataset.scroll)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

/* count-up stat animation */
const statScholarshipsEl = document.getElementById("statScholarshipsCount") || document.querySelector(".hero-stats .stat:first-child .stat-num");
if (statScholarshipsEl && typeof SCHOLARSHIPS !== "undefined" && Array.isArray(SCHOLARSHIPS)) {
  statScholarshipsEl.dataset.count = SCHOLARSHIPS.length;
}

const statNums = document.querySelectorAll(".stat-num");
const statObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting){
      const el = entry.target;
      const target = Number(el.dataset.count);
      let current = 0;
      const step = Math.max(1, Math.round(target / 40));
      const timer = setInterval(() => {
        current += step;
        if (current >= target){ current = target; clearInterval(timer); }
        el.textContent = current;
      }, 25);
      statObserver.unobserve(el);
    }
  });
}, { threshold: 0.6 });
statNums.forEach(el => statObserver.observe(el));

/* =========================================================
   SAATHI CHATBOT (rule-based demo)
   ========================================================= */
const chatToggle = document.getElementById("chatToggle");
const chatPanel = document.getElementById("chatPanel");
const chatMinimize = document.getElementById("chatMinimize");
const chatMessages = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");

chatToggle?.addEventListener("click", () => {
  chatPanel.classList.toggle("open");
  if (chatPanel.classList.contains("open")) chatInput.focus();
});
chatMinimize?.addEventListener("click", () => chatPanel.classList.remove("open"));

function addChatLine(text, who){
  const line = document.createElement("div");
  line.className = `chat-line chat-line-${who}`;
  line.textContent = text;
  chatMessages.appendChild(line);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

/* =========================================================
   SAATHI — knowledge base + reply engine

   Checked in order:
   1. Scholarship lookup — if the message names a scheme in
      SCHOLARSHIPS, the answer is generated live from that
      scheme's real data (amount, deadline, docs), so it's
      always accurate instead of a canned line.
   2. Topic rules — matched on whole words so short keywords
      like "sc" or "st" don't fire inside unrelated words.
   ========================================================= */

function hasKeyword(text, keyword){
  return new RegExp(`\\b${escapeRegex(keyword)}\\b`, "i").test(text);
}
function escapeRegex(s){ return s.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"); }

const SCHOLARSHIP_ALIASES = {
  "nsp-pre-matric-sc":        ["pre-matric sc", "pre matric sc", "class 10 sc scholarship"],
  "nsp-post-matric-st":       ["post-matric st", "post matric st", "tribal affairs scholarship"],
  "ews-central-sector":       ["central sector scheme", "central sector scholarship"],
  "obc-post-matric":          ["obc post-matric", "obc post matric", "obc scholarship"],
  "minority-merit-cum-means": ["merit-cum-means", "merit cum means", "minority scholarship"],
  "pragati-girls-technical":  ["pragati"],
  "inspire-scheme":           ["inspire"],
  "state-topper-up":          ["up board topper", "up topper", "uttar pradesh topper"],
  "maharashtra-ews-fee":      ["ebc fee waiver", "mahadbt", "maharashtra fee waiver"],
  "kvpy-fellowship":          ["kvpy", "research fellowship"],
  "dhfl-need-based-ug":       ["trust scholarship", "need-based ug scholarship"],
  "girl-child-diploma":       ["girl child diploma"],
  "phd-jrf-ugc":              ["jrf", "ugc net", "net-jrf", "junior research fellowship"]
};

function findScholarshipMention(lower){
  for (const s of SCHOLARSHIPS){
    const aliases = SCHOLARSHIP_ALIASES[s.id] || [];
    const nameFirstTwo = s.name.toLowerCase().split(" ").slice(0, 2).join(" ");
    if (aliases.some(a => lower.includes(a)) || lower.includes(s.name.toLowerCase()) || lower.includes(nameFirstTwo)){
      return s;
    }
  }
  return null;
}

function scholarshipAnswer(s){
  const u = getUrgency(s);
  const urgencyPhrase = u.level === "rolling" ? "it's a rolling/ongoing deadline" : `${u.label.toLowerCase()}`;
  return `${s.name} (${s.provider}) offers ${s.amount}, for ${s.levels.map(l => levelLabel[l]).join(", ")} level. It's ${typeLabel[s.type].toLowerCase()}, open to ${s.categories.length > 4 ? "most categories" : s.categories.map(c => c.toUpperCase()).join(", ")} — and right now ${urgencyPhrase}. Key documents: ${s.documents.slice(0, 3).join(", ")}${s.documents.length > 3 ? ", and more" : ""}. Tap "View steps" on its card above for the full checklist.`;
}

const SAATHI_RULES = [
  {
    keywords: ["document", "documents", "papers", "kagaz"],
    reply: "Most scholarships ask for: your latest marksheet, an income certificate (for need-based ones), a category certificate if relevant (SC/ST/OBC/EWS/minority), a bonafide/admission letter from your institute, Aadhaar, and a bank passbook copy in the applicant's own name. Merit-based scholarships usually skip the income certificate. Once you've searched, the 'Document Intelligence' section below your matches lets you tick off what you already have."
  },
  {
    keywords: ["income certificate", "income proof", "tehsildar", "magistrate", "income tax certificate", "itr"],
    reply: "Income Certificate vs ITR: Scholarships require an official 'Income Certificate' issued by revenue authorities (Tehsildar, Sub-Divisional Magistrate [SDM], or Revenue Officer), NOT merely an Income Tax Return (ITR). For salaried families, Form 16 / ITR acts as supporting evidence, but for agricultural/informal income, the Patwari or Lekhpal conducts a field inquiry. Timeline: 7–15 working days. Fee: ₹20–₹50 (e-District / CSC centers). Validity: 1 financial year. Visit our Documents page (documents.html) for full official authority workflows."
  },
  {
    keywords: ["recommendation", "lor", "letter of recommendation", "reference letter"],
    reply: "Letter of Recommendation (LOR): Needed for merit, doctoral, study-abroad, and research fellowships. Obtain it from your department Head, Dean, or Professor who taught you relevant subjects. We have an interactive 'Interactive LOR Generator' on our Documents page (documents.html) where you can fill in student & faculty details, preview the draft, copy to clipboard, or export as a .txt letter immediately!"
  },
  {
    keywords: ["postman", "postman statement", "postal address", "postmaster"],
    reply: "Postman Statement / Address Verification: Issued by your local Sub-Postmaster or Beat Postman with official postal rubber stamp. It certifies that the student/family has resided at the specified rural or unnumbered residential address for at least 1–3 years. Often requested when formal house tax or utility bills are unavailable. Usually completed in 1–3 days with zero official fee."
  },
  {
    keywords: ["passport", "passport document", "passport seva"],
    reply: "Passport Requirements: Keep ready: 1) Proof of Date of Birth (Aadhaar, Birth Certificate, or 10th marksheet), 2) Proof of Present Address (Aadhaar, Voter ID, Bank Passbook with photo, or Electricity bill), and 3) Non-ECR proof (Class 10+ passing certificate). Book appointments at passportindia.gov.in. Normal fee: ₹1,500 (15–30 days); Tatkaal: ₹3,500 (3–7 days). Check our Documents page for full checklist."
  },
  {
    keywords: ["vault", "digilocker", "dossier", "auto feed", "save documents", "library"],
    reply: "Avsar DigiLocker Vault: You can upload your documents (Marksheet, Income, Caste, Aadhaar, Bank Passbook, LOR) ONCE into your browser's private vault on documents.html. When you check scholarships on this page, Avsar auto-matches your saved files and lets you download a ready-to-submit 'Application Dossier (.json)' directly—eliminating the hassle of clicking photos and converting PDFs every time!"
  },
  {
    keywords: ["ews"],
    reply: "EWS (Economically Weaker Section) covers General category students whose family income is below the government's EWS threshold (currently ₹8 lakh/year) and who don't fall under any reserved category (SC/ST/OBC). You'll need a specific EWS certificate, not a caste certificate, issued by a competent authority (Tehsildar/SDM)."
  },
  {
    keywords: ["obc", "non-creamy", "ncl", "creamy layer"],
    reply: "OBC-NCL means OBC Non-Creamy Layer — it confirms your family income is below the 'creamy layer' cutoff (currently ₹8 lakh/year, revised periodically). Unlike a caste certificate, the NCL certificate needs renewal — usually every 1–3 years — so check the issue date before applying."
  },
  {
    keywords: ["sc", "scheduled caste"],
    reply: "SC (Scheduled Caste) scholarships need a valid caste certificate issued by a competent authority (Tehsildar/SDM/District Magistrate). Unlike OBC-NCL, this certificate doesn't expire — but some portals still ask for one issued within the last few years, so check the specific scheme's notification."
  },
  {
    keywords: ["st", "scheduled tribe", "tribal"],
    reply: "ST (Scheduled Tribe) scholarships need a valid tribe certificate — issued by the same authority as caste certificates. Many are run by the Ministry of Tribal Affairs and cover tuition plus a maintenance allowance, not just a flat amount, so check the specific scheme for what's included."
  },
  {
    keywords: ["minority", "minorities", "which communities"],
    reply: "The notified minority communities for central scholarships are Muslim, Christian, Sikh, Buddhist, Jain, and Parsi. You'll need a community certificate along with income proof — most minority scholarships are also income-capped, so both documents matter."
  },
  {
    keywords: ["merit", "need based", "need-based", "difference"],
    reply: "Merit-based scholarships are awarded purely on marks or exam rank, regardless of family income. Need-based ones are awarded mainly on family income, usually with a minimum passing score as a basic bar. A few, marked 'merit or need-based' here, combine the two — either route can qualify you."
  },
  {
    keywords: ["deadline", "missed", "late", "last date"],
    reply: "Check the Deadline Radar strip near the top of the page — it colour-codes every scheme by urgency: green means comfortably far off, amber means apply soon, red means it's closing within two weeks. If you've already missed one, look for a second window; many state portals reopen briefly for late corrections."
  },
  {
    keywords: ["qualify", "eligible", "eligibility"],
    reply: "The quickest way is to use the eligibility checker above — it compares your education level, category, marks, and income against every scholarship in this list, and each result also shows a 'Why this matches you' breakdown and a match-strength estimate. Ask me about a specific scheme by name for more detail."
  },
  {
    keywords: ["match strength", "probability", "chance", "how likely"],
    reply: "The percentage on each result card is a transparent estimate — it rewards how comfortably you clear the score and income bars, not just a pass/fail. It's a heuristic to help you prioritise which forms to fill first, not a guarantee of selection; the actual decision is always made by the scholarship provider."
  },
  {
    keywords: ["why this matches", "why match", "explain match"],
    reply: "Click 'Why this matches you' on any result card — it lists the exact reasons that scheme matched your inputs (level, category, score, income, gender, state) in plain language, generated fresh from your own answers."
  },
  {
    keywords: ["college not listed", "not listed", "private college"],
    reply: "Eligibility usually depends on your course and category, not whether your specific college is named — as long as it's a recognised (AICTE/UGC/state-affiliated) institution, most scholarships still apply. Double-check the specific scheme's official notification to be sure your college qualifies."
  },
  {
    keywords: ["how to apply", "application process", "steps to apply", "apply kaise"],
    reply: "Broadly: 1) register on the relevant portal — usually the National Scholarship Portal (scholarships.gov.in) or a state/AICTE portal, 2) fill in your academic and category details and upload documents, 3) get the form verified by your school or college, 4) track status online until it's approved and disbursed. Each result card's 'View steps' button has the exact sequence for that scheme."
  },
  {
    keywords: ["nsp", "national scholarship portal", "register", "registration"],
    reply: "The National Scholarship Portal (scholarships.gov.in) hosts most central and many state scholarships. You register once as a fresh applicant with your Aadhaar and basic details, then apply separately to each scheme you're eligible for — your institute verifies each application before it moves to the district/state level."
  },
  {
    keywords: ["bank account", "dbt", "disburse", "disbursement", "aadhaar seeding", "direct benefit"],
    reply: "Scholarship money is paid through Direct Benefit Transfer (DBT) straight into your bank account, so the account must be Aadhaar-seeded (linked and NPCI-mapped) and in the student's own name — a parent's account usually won't work. Get this done at your bank before applying, since it's a common cause of delayed payments."
  },
  {
    keywords: ["renew", "renewal", "every year", "one time", "one-time"],
    reply: "Most scholarships (aside from clearly one-time awards like state topper prizes) need renewal each year — you'll typically have to show you passed without a backlog and re-upload that year's fee receipt or bonafide certificate. Check each scheme's steps for its specific renewal condition."
  },
  {
    keywords: ["backlog", "fail", "supplementary", "compartment"],
    reply: "Having a backlog or failing a subject can pause renewal for most scholarships, since they usually require a clean pass each year. If it happens, contact your institute's scholarship cell — some schemes allow one supplementary attempt before discontinuing the award, but this varies by scheme."
  },
  {
    keywords: ["multiple scholarships", "more than one", "two scholarships", "combine"],
    reply: "You can usually apply to more than one scholarship, but most portals (like NSP) don't allow you to hold two central/state scholarships at the same time for the same purpose — read the fine print on each. Private or institution-specific ones can often be combined with a government scholarship, though."
  },
  {
    keywords: ["rejected", "not approved", "application rejected", "reapply"],
    reply: "Common rejection reasons are: income certificate too old, Aadhaar-bank mismatch, incomplete institute verification, or applying after the category/marks cutoff. Check the rejection remark on the portal — most schemes let you correct and resubmit within a short window before the final deadline."
  },
  {
    keywords: ["domicile", "domicile certificate"],
    reply: "A domicile certificate proves you're a resident of a particular state — needed mainly for state-specific scholarships. Apply through your state's e-district or revenue department portal with proof of residence (ration card, voter ID, or a parent's domicile certificate)."
  },
  {
    keywords: ["girl", "girl child", "only girls"],
    reply: "Several scholarships here are reserved for girl students — like the AICTE Pragati Scholarship and the Girl Child Diploma Scholarship. These typically also cap eligibility to one girl per family among two siblings, so check that condition specifically."
  },
  {
    keywords: ["phd", "doctoral", "research fellowship", "jrf", "net"],
    reply: "For PhD-level support, the main route is the UGC Junior Research Fellowship — you clear UGC-NET with a JRF tag, then secure provisional PhD admission within two years to start drawing the monthly fellowship. Ask me 'JRF' for the specific amount and steps."
  },
  {
    keywords: ["diploma", "iti", "polytechnic"],
    reply: "Diploma and ITI students are covered by a smaller set of schemes here — mainly state technical education scholarships and the Girl Child Diploma Scholarship. Select 'Diploma / ITI' in the checker above to see exactly which ones you qualify for."
  },
  {
    keywords: ["how much", "amount", "money will i get"],
    reply: "Amounts vary a lot by scheme — from a few thousand rupees a year for school-level scholarships to full tuition plus a monthly stipend for research fellowships. Ask me about a specific scholarship by name, or check the amount listed on each result card above, for the exact figure."
  },
  {
    keywords: ["internship", "job", "research opportunity", "opportunity graph", "what next", "after scholarship"],
    reply: "Once you have matches, scroll to the 'Opportunity Graph' section below your results — it maps your top match to typical next-step internships, junior roles, and research openings for students at the same stage, so a scholarship isn't a dead end."
  },
  {
    keywords: ["hi", "hello", "namaste", "hey"],
    reply: "नमस्ते! Ask me about eligibility, documents, deadlines, a specific scheme by name (like 'INSPIRE' or 'Pragati'), or how the match-strength and document checklist features work."
  },
  {
    keywords: ["thank you", "thanks", "thank"],
    reply: "You're welcome — good luck with the application! Come back any time if another question comes up."
  },
  {
    keywords: ["bye", "goodbye", "see you"],
    reply: "All the best with your scholarships! Come back if you need help with documents or deadlines later."
  },
  {
    keywords: ["bonafide", "bonafide certificate", "college certificate"],
    reply: "A Bonafide Certificate is issued by your school or college registrar certifying that you are a currently enrolled student in a specific course and academic year. Most scholarship portals (including NSP and State portals) require a recent Bonafide certificate stamped and signed by the Head of Institution."
  },
  {
    keywords: ["biometric", "biometric authentication", "nsp biometric", "face auth"],
    reply: "NSP introduced mandatory biometric authentication (Aadhaar Face RD / fingerprint scan) for applicants and Institute Nodal Officers (INOs). Ensure your mobile number is linked to your Aadhaar card so you can complete e-KYC and biometric verification at your college camp or designated CSC centre."
  },
  {
    keywords: ["gap year", "education gap", "gap affidavit", "study gap"],
    reply: "If you have a gap of 1 or more years between your previous degree/class and current course, most government scholarship schemes require a 'Gap Year Affidavit' on stamp paper notarized by a notary public, declaring you were not enrolled elsewhere and did not receive concurrent scholarship funding."
  },
  {
    keywords: ["issuing authority", "who issues income certificate", "tehsildar", "sdm"],
    reply: "For national scholarships (NSP), income and caste certificates must be issued by a competent executive magistrate or revenue authority (such as Tehsildar, Sub-Divisional Magistrate SDM, or Revenue Officer). Certificates issued by private bodies, employers, or local corporators are usually rejected during institute scrutiny."
  },
  {
    keywords: ["disability", "specially abled", "pwd", "differently abled", "saksham"],
    reply: "Students with 40% or more benchmark disability can apply for the AICTE Saksham Scholarship (Rs. 50,000/year) for technical education courses. You will need a Disability Certificate issued by a Government Medical Board, your Aadhaar card, and income certificate. Apply via aicte-india.org before the November deadline."
  },
  {
    keywords: ["minority", "muslim", "christian", "sikh", "jain", "parsi", "buddhist"],
    reply: "Students from minority communities (Muslim, Christian, Sikh, Buddhist, Jain, Zoroastrian/Parsi) can apply for the Post-Matric Scholarship for Minorities through the National Scholarship Portal. Family income must be under Rs. 2 lakh/year. You need a Minority Community certificate from the appropriate religious body or SDM."
  },
  {
    keywords: ["disability certificate", "udid", "unique disability id"],
    reply: "Get your Disability Certificate from the nearest District Hospital's Medical Board or government hospital. For a permanent digital certificate, apply for UDID (Unique Disability ID) at swavlambancard.gov.in — this is now accepted by most scholarship portals and is easier to verify online."
  },
  {
    keywords: ["who are you", "what can you do", "what is saathi"],
    reply: "I'm Saathi, a built-in guide for this scholarship list — ask me about eligibility rules, required documents, deadlines, match strength, or any specific scheme by name and I'll answer from what's on this page."
  }
  ,
  {
    keywords: ["creamy layer","obc ncl","non creamy layer","obc validity"],
    reply: "For OBC category scholarships, you must provide an 'OBC Non-Creamy Layer (NCL)' certificate issued in the current financial year. Central portals like NSP strictly do not accept State-level backward certificates if they are not in Central OBC format or are older than 1 year."
  }
  ,
  {
    keywords: ["pfms","payment pending","pfms status","under processing with agency"],
    reply: "If your NSP status reads 'Payment Pending at PFMS' or 'Under Processing with Agency', your scholarship is sanctioned and at the treasury queue! The Public Financial Management System (PFMS) handles DBT bank transfers. You can track exact transfer UTR at pfms.nic.in using your NSP Application ID or Account Number."
  }
  ,
  {
    keywords: ["single mother","single parent","fatherless","orphan"],
    reply: "Several government and private scholarships offer dedicated income relaxation or reservation for children of single mothers, widows, or orphaned students. For these applications, attach an affidavit or death certificate of the deceased parent to qualify for 100% tuition waivers under priority quota."
  }
  ,
  {
    keywords: ["fee receipt","tuition breakdown","fee waiver","non refundable fee"],
    reply: "When scholarship guidelines ask for a 'Fee Receipt', submit an official breakdown receipt signed by your college finance officer showing separate heads: Tuition Fee, Exam Fee, Library Fee, and Caution Deposit. Schemes usually reimburse non-refundable tuition fees only."
  }
  ,
  {
    keywords: ["hostel certificate","day scholar vs hosteller","hostel allowance"],
    reply: "Hosteller grants (like in Ishan Uday or Vidyasiri) are typically 2x higher than day scholar rates. To claim the hosteller amount, you must upload an official Hostel Certificate from your university or government-recognized hostel warden confirming room occupancy."
  }
  ,
  {
    keywords: ["studying outside state","interstate admission","other state college"],
    reply: "If you are studying in another state (e.g., student from Bihar studying in Karnataka), you can still claim your home state post-matric scholarship! Select 'Institute outside State' during NSP or state portal application and get the form countersigned by your college Nodal Officer."
  }
];

function saathiReply(userText){
  const lower = userText.toLowerCase();

  const namedScholarship = findScholarshipMention(lower);
  if (namedScholarship) return scholarshipAnswer(namedScholarship);

  for (const rule of SAATHI_RULES){
    if (rule.keywords.some(k => hasKeyword(lower, k))) return rule.reply;
  }
  return "I don't have a specific answer for that yet — try asking about documents, income certificate, EWS/OBC/SC/ST, deadlines, match strength, or a scholarship by name (e.g. 'INSPIRE' or 'Pragati'). You can also use the eligibility checker above for a personalised match.";
}

chatForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  addChatLine(text, "user");
  chatInput.value = "";
  setTimeout(() => addChatLine(saathiReply(text), "bot"), 380);
});

document.querySelectorAll("[data-ask]").forEach(el => {
  el.addEventListener("click", () => {
    chatPanel.classList.add("open");
    const q = el.dataset.ask;
    addChatLine(q, "user");
    setTimeout(() => addChatLine(saathiReply(q), "bot"), 380);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  });
});

document.getElementById("chatQuickReplies")?.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-ask]");
  if (!btn) return;
  const q = btn.dataset.ask;
  addChatLine(q, "user");
  setTimeout(() => addChatLine(saathiReply(q), "bot"), 380);
});

/* =========================================================
   INIT
   ========================================================= */
renderRadar();

/* =========================================================
   MOBILE HAMBURGER MENU
   ========================================================= */
(function(){
  const hamburger = document.getElementById('navHamburger');
  const mobileMenu = document.getElementById('navMobileMenu');
  if (!hamburger || !mobileMenu) return;

  hamburger.addEventListener('click', function(){
    const isOpen = mobileMenu.classList.toggle('open');
    hamburger.classList.toggle('open', isOpen);
    hamburger.setAttribute('aria-expanded', isOpen);
  });

  // Close menu when a link is clicked
  mobileMenu.querySelectorAll('a').forEach(function(link){
    link.addEventListener('click', function(){
      mobileMenu.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    });
  });

  // Close menu on Escape key press
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && mobileMenu.classList.contains('open')){
      mobileMenu.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
      hamburger.focus();
    }
  });

  // Auto-close if screen resized to desktop viewport
  window.addEventListener('resize', function(){
    if (window.innerWidth > 780 && mobileMenu.classList.contains('open')){
      mobileMenu.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    }
  });
})();

/* =========================================================
   MOBILE QUICK-PILL SCROLL SPY
   ========================================================= */
(function(){
  const pills = document.querySelectorAll('.nav-mobile-pills .nav-pill');
  if (!pills.length) return;
  const sections = ['checker', 'how', 'saathi'];
  window.addEventListener('scroll', function(){
    let current = '';
    sections.forEach(function(id){
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= 120) {
        current = id;
      }
    });
    pills.forEach(function(pill){
      const href = pill.getAttribute('href');
      if (href && href.startsWith('#')) {
        const targetId = href.replace('#', '');
        pill.classList.toggle('nav-pill-active', targetId === current);
      }
    });
  }, { passive: true });
})();
