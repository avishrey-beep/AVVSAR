/**
 * Avsar — Google Login Gmail Notification Relay (Google Apps Script)
 *
 * Deployment steps:
 * 1. Go to https://script.google.com and create a new project.
 * 2. Paste this file into Code.gs and optionally set ALLOWED_CLIENT_ID below.
 * 3. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy the Web App URL (https://script.google.com/macros/s/.../exec)
 *    and set it in index.html's <meta name="avsar-login-mailer-url" content="...">
 *    or in the Avsar OAuth Setup dialog.
 */

const ALLOWED_CLIENT_ID = ""; // Optional: paste your *.apps.googleusercontent.com Client ID to enforce audience checks
const APP_NAME = "Avsar — Student Opportunity Passbook";
const APP_URL = "https://avishrey-beep.github.io/AVVSAR/";

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: "Avsar Gmail Login Notifier",
    timestamp: new Date().toISOString()
  });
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
    email: info.email,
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
    email: profile.email,
    name: profile.name || profile.given_name || profile.email.split("@")[0],
    sub: profile.sub || ""
  };
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const body = JSON.parse(raw);

    let verifiedUser;
    if (body.idToken) {
      verifiedUser = verifyGoogleIdToken(body.idToken);
    } else if (body.accessToken) {
      verifiedUser = verifyGoogleAccessToken(body.accessToken);
    } else {
      throw new Error("Missing Google authentication token.");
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
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : "Failed to send login email."
    });
  }
}
