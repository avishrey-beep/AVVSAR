/**
 * Avsar — Gmail OTP & Login Notification Relay (Google Apps Script)
 *
 * Deployment steps (takes ~1 minute, completely free):
 * 1. Open https://script.google.com and click "New project".
 * 2. Replace Code.gs with this file (optionally set ALLOWED_CLIENT_ID below).
 * 3. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Authorize Gmail sending permissions and copy the /exec Web App URL:
 *    https://script.google.com/macros/s/.../exec
 * 5. Paste the /exec URL into <meta name="avsar-login-mailer-url" content="...">
 *    in index.html (or click "Connect Gmail Relay" on the Avsar login card).
 */

const ALLOWED_CLIENT_ID = ""; // Optional: *.apps.googleusercontent.com Client ID if using One-Tap OAuth too
const APP_NAME = "Avsar — Student Opportunity Passbook";
const APP_URL = "https://avishrey-beep.github.io/AVVSAR/";
const OTP_TTL_SECONDS = 600; // 10 minutes
const OTP_COOLDOWN_SECONDS = 30;
const OTP_MAX_ATTEMPTS = 5;

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: "Avsar Gmail OTP & Login Notifier",
    modes: ["gmail-otp", "google-oauth"],
    timestamp: new Date().toISOString()
  });
}

function isValidGmailAddress(email) {
  if (typeof email !== "string") return false;
  return /^[^\s@]+@(gmail\.com|googlemail\.com)$/i.test(email.trim());
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function maskEmail(email) {
  const parts = String(email || "").split("@");
  if (parts.length !== 2) return email;
  const local = parts[0];
  const visible = local.slice(0, Math.min(2, local.length));
  return visible + "***@" + parts[1];
}

function bytesToHex(bytes) {
  return bytes
    .map(function(b) {
      const v = b < 0 ? b + 256 : b;
      return (v < 16 ? "0" : "") + v.toString(16);
    })
    .join("");
}

function sha256Hex(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytesToHex(digest);
}

function generateSixDigitOtp() {
  const entropy = Utilities.getUuid() + "|" + Date.now() + "|" + Math.random();
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, entropy, Utilities.Charset.UTF_8);
  const n =
    ((digest[0] & 0xff) << 24) |
    ((digest[1] & 0xff) << 16) |
    ((digest[2] & 0xff) << 8) |
    (digest[3] & 0xff);
  const positive = n >>> 0;
  return String(positive % 1000000).padStart(6, "0");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function verifyGoogleIdToken(idToken) {
  const url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken);
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw new Error("Invalid or expired Google ID token.");
  }
  const info = JSON.parse(res.getContentText());
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  if (!info.email || !emailVerified) {
    throw new Error("Google account email is not verified.");
  }
  if (ALLOWED_CLIENT_ID && info.aud !== ALLOWED_CLIENT_ID) {
    throw new Error("Google token client ID mismatch.");
  }
  return {
    email: normalizeEmail(info.email),
    name: info.name || info.given_name || info.email.split("@")[0],
    sub: info.sub || ""
  };
}

function verifyGoogleAccessToken(accessToken) {
  const tokenInfoUrl = "https://oauth2.googleapis.com/tokeninfo?access_token=" + encodeURIComponent(accessToken);
  const tokenRes = UrlFetchApp.fetch(tokenInfoUrl, { muteHttpExceptions: true });
  if (tokenRes.getResponseCode() !== 200) {
    throw new Error("Invalid or expired Google access token.");
  }
  const tokenInfo = JSON.parse(tokenRes.getContentText());
  if (ALLOWED_CLIENT_ID && tokenInfo.aud !== ALLOWED_CLIENT_ID) {
    throw new Error("Google access token client ID mismatch.");
  }

  const userRes = UrlFetchApp.fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: "Bearer " + accessToken },
    muteHttpExceptions: true
  });
  if (userRes.getResponseCode() !== 200) {
    throw new Error("Could not retrieve Google user profile.");
  }
  const profile = JSON.parse(userRes.getContentText());
  const emailVerified = profile.email_verified === true || profile.email_verified === "true";
  if (!profile.email || !emailVerified) {
    throw new Error("Google account email is not verified.");
  }
  return {
    email: normalizeEmail(profile.email),
    name: profile.name || profile.given_name || profile.email.split("@")[0],
    sub: profile.sub || ""
  };
}

function handleRequestOtp(body) {
  const email = normalizeEmail(body.email);
  if (!isValidGmailAddress(email)) {
    throw new Error("Please enter a valid Gmail address ending in @gmail.com.");
  }

  const rawName = String(body.name || "").trim();
  const displayName = rawName ? rawName.slice(0, 80) : email.split("@")[0];
  const emailHash = sha256Hex(email);
  const cache = CacheService.getScriptCache();
  const cooldownKey = "avsar_cd_" + emailHash;
  if (cache.get(cooldownKey)) {
    throw new Error("A code was just sent. Please wait " + OTP_COOLDOWN_SECONDS + " seconds before requesting another.");
  }

  const otp = generateSixDigitOtp();
  const salt = Utilities.getUuid();
  const otpHash = sha256Hex(email + "|" + salt + "|" + otp);
  const expiresAt = Date.now() + OTP_TTL_SECONDS * 1000;

  const otpKey = "avsar_otp_" + emailHash;
  cache.put(otpKey, JSON.stringify({
    otpHash: otpHash,
    salt: salt,
    name: displayName,
    attempts: 0,
    expiresAt: expiresAt
  }), OTP_TTL_SECONDS);
  cache.put(cooldownKey, "1", OTP_COOLDOWN_SECONDS);

  const loginTimestamp = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone() || "Asia/Kolkata",
    "dd MMM yyyy, hh:mm a z"
  );
  const origin = body.origin || APP_URL;

  const subject = otp + " is your " + APP_NAME + " Gmail sign-in code";
  const plainBody = [
    "Hi " + displayName + ",",
    "",
    "Your 6-digit verification code to sign in to " + APP_NAME + " is:",
    "",
    "    " + otp,
    "",
    "This code expires in 10 minutes.",
    "",
    "Sign-in request details:",
    "- Gmail: " + email,
    "- Requested: " + loginTimestamp,
    "- Website: " + origin,
    "",
    "If you did not request this login code, you can safely ignore this email."
  ].join("\n");

  const htmlBody =
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;color:#1e293b;">' +
      '<div style="background:#321E48;color:#D9FFF4;padding:18px 22px;border-radius:6px 6px 0 0;">' +
        '<h2 style="margin:0;font-size:20px;">Avsar (अवसर)</h2>' +
        '<p style="margin:4px 0 0;font-size:12px;color:#65DCD5;">Gmail Sign-In Verification Code</p>' +
      '</div>' +
      '<div style="background:#ffffff;padding:22px;border-radius:0 0 6px 6px;">' +
        '<p style="margin-top:0;">Hi <strong>' + escapeHtml(displayName) + '</strong>,</p>' +
        '<p>Use this 6-digit code to finish signing in to <strong>' + escapeHtml(APP_NAME) + '</strong> with your Gmail:</p>' +
        '<div style="margin:18px 0;padding:16px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;text-align:center;">' +
          '<span style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#321E48;">' + escapeHtml(otp) + '</span>' +
        '</div>' +
        '<p style="font-size:13px;color:#475569;">Valid for <strong>10 minutes</strong>. Do not share this code with anyone.</p>' +
        '<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">' +
          '<tr><td style="padding:6px 0;color:#64748b;">Gmail Account</td><td style="padding:6px 0;font-weight:600;">' + escapeHtml(email) + '</td></tr>' +
          '<tr><td style="padding:6px 0;color:#64748b;">Requested At</td><td style="padding:6px 0;font-weight:600;">' + escapeHtml(loginTimestamp) + '</td></tr>' +
          '<tr><td style="padding:6px 0;color:#64748b;">Website</td><td style="padding:6px 0;">' + escapeHtml(origin) + '</td></tr>' +
        '</table>' +
        '<p style="margin:18px 0 0;"><a href="' + escapeHtml(APP_URL) + '" style="display:inline-block;background:#321E48;color:#65DCD5;text-decoration:none;padding:10px 18px;border-radius:4px;font-weight:600;">Return to Avsar →</a></p>' +
      '</div>' +
    '</div>';

  MailApp.sendEmail({
    to: email,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody
  });

  return jsonResponse({
    ok: true,
    email: email,
    maskedEmail: maskEmail(email),
    expiresInMinutes: Math.round(OTP_TTL_SECONDS / 60),
    cooldownSeconds: OTP_COOLDOWN_SECONDS
  });
}

function handleVerifyOtp(body) {
  const email = normalizeEmail(body.email);
  const otp = String(body.otp || "").trim();
  if (!isValidGmailAddress(email)) {
    throw new Error("Please enter a valid Gmail address.");
  }
  if (!/^\d{6}$/.test(otp)) {
    throw new Error("Enter the 6-digit verification code from your Gmail.");
  }

  const emailHash = sha256Hex(email);
  const otpKey = "avsar_otp_" + emailHash;
  const cache = CacheService.getScriptCache();
  const rawRecord = cache.get(otpKey);
  if (!rawRecord) {
    throw new Error("Verification code expired or not requested. Please request a new code.");
  }

  const record = JSON.parse(rawRecord);
  if (!record.expiresAt || Date.now() > record.expiresAt) {
    cache.remove(otpKey);
    throw new Error("Verification code expired. Please request a new code.");
  }

  const expectedHash = sha256Hex(email + "|" + record.salt + "|" + otp);
  if (expectedHash !== record.otpHash) {
    const nextAttempts = Number(record.attempts || 0) + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      cache.remove(otpKey);
      throw new Error("Too many incorrect attempts. Please request a new verification code.");
    }
    const remainingSeconds = Math.max(10, Math.ceil((record.expiresAt - Date.now()) / 1000));
    record.attempts = nextAttempts;
    cache.put(otpKey, JSON.stringify(record), remainingSeconds);
    throw new Error("Incorrect verification code. Please check your Gmail and try again.");
  }

  cache.remove(otpKey);

  return jsonResponse({
    ok: true,
    verified: true,
    user: {
      name: record.name || email.split("@")[0],
      email: email,
      authProvider: "gmail",
      authMode: "gmail-otp",
      emailVerified: true
    }
  });
}

function handleGoogleOAuthLoginEmail(body) {
  let verifiedUser;
  if (body.idToken) {
    verifiedUser = verifyGoogleIdToken(body.idToken);
  } else if (body.accessToken) {
    verifiedUser = verifyGoogleAccessToken(body.accessToken);
  } else {
    throw new Error("Missing Google authentication token or OTP action.");
  }

  const loginTimestamp = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone() || "Asia/Kolkata",
    "dd MMM yyyy, hh:mm a z"
  );
  const origin = body.origin || APP_URL;

  const subject = APP_NAME + " — Sign-in confirmation";
  const plainBody = [
    "Hi " + verifiedUser.name + ",",
    "",
    "You signed in to " + APP_NAME + " using your Google account (" + verifiedUser.email + ").",
    "",
    "Sign-in details:",
    "- Account: " + verifiedUser.email,
    "- Time: " + loginTimestamp,
    "- Website: " + origin,
    "",
    "Open your Scholarship Opportunity Passbook: " + APP_URL,
    "",
    "If you did not initiate this sign-in, please review your Google Account security settings."
  ].join("\n");

  const htmlBody =
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;color:#1e293b;">' +
      '<div style="background:#321E48;color:#D9FFF4;padding:18px 22px;border-radius:6px 6px 0 0;">' +
        '<h2 style="margin:0;font-size:20px;">Avsar (अवसर)</h2>' +
        '<p style="margin:4px 0 0;font-size:12px;color:#65DCD5;">Student Opportunity Passbook — Sign-In Alert</p>' +
      '</div>' +
      '<div style="background:#ffffff;padding:22px;border-radius:0 0 6px 6px;">' +
        '<p style="margin-top:0;">Hi <strong>' + escapeHtml(verifiedUser.name) + '</strong>,</p>' +
        '<p>Your sign-in to <strong>' + escapeHtml(APP_NAME) + '</strong> with your Google account was successful.</p>' +
        '<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">' +
          '<tr><td style="padding:6px 0;color:#64748b;">Google Account</td><td style="padding:6px 0;font-weight:600;">' + escapeHtml(verifiedUser.email) + '</td></tr>' +
          '<tr><td style="padding:6px 0;color:#64748b;">Sign-in Time</td><td style="padding:6px 0;font-weight:600;">' + escapeHtml(loginTimestamp) + '</td></tr>' +
          '<tr><td style="padding:6px 0;color:#64748b;">Origin</td><td style="padding:6px 0;">' + escapeHtml(origin) + '</td></tr>' +
        '</table>' +
        '<p style="margin:20px 0;"><a href="' + escapeHtml(APP_URL) + '" style="display:inline-block;background:#321E48;color:#65DCD5;text-decoration:none;padding:10px 18px;border-radius:4px;font-weight:600;">Open My Opportunity Passbook →</a></p>' +
        '<p style="font-size:12px;color:#64748b;margin-bottom:0;">If this was not you, check your Google Account activity immediately.</p>' +
      '</div>' +
    '</div>';

  MailApp.sendEmail({
    to: verifiedUser.email,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody
  });

  return jsonResponse({
    ok: true,
    sentTo: verifiedUser.email,
    timestamp: loginTimestamp
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const body = JSON.parse(raw);

    if (body.action === "request_otp") {
      return handleRequestOtp(body);
    }
    if (body.action === "verify_otp") {
      return handleVerifyOtp(body);
    }
    return handleGoogleOAuthLoginEmail(body);
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : "Authentication request failed."
    });
  }
}
