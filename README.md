<div align="center">

# 🎓 Avsar <span style="font-weight:normal">(अवसर)</span>

### *Find the scholarship that's already looking for you*

**एक अवसर, हज़ार संभावनाएं** — *one opportunity, a thousand possibilities*

[![Live Demo](https://img.shields.io/badge/🔗_Live_Demo-avishrey--beep.github.io-6C5CE7?style=for-the-badge)](https://avishrey-beep.github.io/AVVSAR/)
[![Deploy to GitHub Pages](https://github.com/avishrey-beep/AVVSAR/actions/workflows/deploy.yml/badge.svg)](https://github.com/avishrey-beep/AVVSAR/actions/workflows/deploy.yml)
[![GitHub Pages](https://img.shields.io/badge/Hosted_on-GitHub_Pages-222222?style=for-the-badge&logo=github)](https://pages.github.com/)
[![Status](https://img.shields.io/badge/Status-Active_Prototype-2ECC71?style=for-the-badge)]()
[![Privacy](https://img.shields.io/badge/Privacy-100%25_Client--Side-blue?style=for-the-badge)]()
[![Tests](https://img.shields.io/badge/Tests-12%20Passing-brightgreen?style=for-the-badge)](test.html)
[![Scholarships](https://img.shields.io/badge/Scholarships-158%20Schemes-orange?style=for-the-badge)](script.js)
[![CONTRIBUTING](https://img.shields.io/badge/Contributing-Welcome-9B59B6?style=for-the-badge)](CONTRIBUTING.md)

</div>

---

## ✨ What is Avsar?

> Every year, thousands of scholarships across India go **unclaimed** — not because students aren't eligible, but because they **never hear about them**.

**Avsar** is a front-end platform that flips the script: instead of making students hunt through endless generic PDFs or confusing portals, it checks their *exact* profile — education stage, category, academic score, family income bracket, and state of domicile — against real eligibility rules and instantly delivers a personalized **Opportunity Passbook**.

Alongside the passbook sits **Saathi**, a bilingual (Hindi/English) conversational companion that resolves real-world application dilemmas in plain language.

---

## 🧭 Core Architectural Pillars

```
┌────────────────────────────────────────────────────────────────────────┐
│                          AVSAR CLIENT ENGINE                           │
├──────────────────┬───────────────────┬─────────────────────────────────┤
│  1. AUTH GATE    │ 2. MATCH ENGINE   │ 3. RADAR & ROADMAP              │
│  - Passbook login│ - Stage & Category│ - Real-time deadline sorting    │
│  - Guest fallback│ - Income & Score  │ - Required document checklist   │
│  - Local storage │ - Need vs Merit   │ - Opportunity Graph (SVG)       │
└──────────────────┴───────────────────┴─────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   SAATHI CONVERSATIONAL ADVISOR                        │
│   - Bilingual rule-based reasoning engine                              │
│   - Step-by-step guidance on certificates, portals, & deadlines        │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Key Features

### 📱 Mobile-First Navigation & Document Visibility
- **Upward-Direction Quick Navigation Bar**: Positioned immediately adjacent to the Avsar brand header on desktop, and rendered as a sticky horizontal quick-pill bar directly under the header on phones for instant one-tap access to the Document Centre and Scholarship Finder.
- **Scrollspy Dynamic Indicator**: Active pills update in real-time as users scroll through the eligibility checker, how it works, and Saathi sections.
- **Accessible Hamburger Drawer**: Seamlessly reveals Documents Guide, Saathi Assistant, and Scholarship Checker on mobile screens.
- **Touch & Keyboard Compliant**: Supports escape key dismiss, ARIA states, and viewport auto-reset.
### 1. 🔐 Interactive Student Opportunity Passbook
- Instant browser-based session initialization with personalized passbook UI.
- Fast guest mode fallback without requiring registration.
- Local state persistence ensures data remains private and confidential.

### 2. 🎯 Precision Eligibility Engine
- Evaluates scholarships across **6 education levels** (*Class 10 through PhD*).
- Supports all demographic reservations (*General, OBC, SC, ST, EWS, Minority*).
- Dynamic filtering across merit requirements, household income ceilings, gender, and state/UT quotas.
- Balanced 3-column ledger layout grouping stage, category, and state with eligibility criteria without grid gaps.

### 3. ⏱️ Deadline Radar
- Real-time urgency calculation for active application cycles.
- Categorized badges for immediate action (*Closing soon, Next 30 days, Open*).

### 4. 📂 Document Intelligence & Locker
- Deduplicates document requirements across all matched scholarships.
- Dynamic progress tracker calculating preparation completion percentage.
- Interactive checkboxes to mark arranged documents in real time.

### 5. 🌐 Interactive Opportunity Graph
- Vector-rendered SVG visualizer connecting each scholarship to high-impact future milestones.
- Maps pathways into summer internships, industry jobs, or research fellowships.

### 6. 💬 Saathi Bilingual Advisor
- Quick-response intelligence addressing common document and verification hurdles:
  - *Income certificate rules for agricultural households*
  - *School/College verification protocols on the National Scholarship Portal (NSP)*
  - *What to do when missing a state portal cutoff*

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **Structure** | Semantic HTML5 with accessibility attributes |
| **Styling** | Modern CSS3 (CSS Variables, Flexbox, Grid, Glassmorphism) |
| **Logic** | Vanilla ES6+ JavaScript (Zero external framework dependencies) |
| **Graphics** | Dynamic SVG (Vector network diagrams & passbook stamps) |
| **Storage** | Browser `localStorage` (No server-side telemetry or tracking) |
| **Deployment** | GitHub Pages static continuous delivery |

---


---

## 🌐 Production Deployment Architecture

Avsar **v2.1.0** is deployed as a high-reliability, zero-latency static single-page application and document intelligence vault on **GitHub Pages**:

- **Continuous Deployment Pipeline**: Triggered on every push to `main` using GitHub Actions (`.github/workflows/deploy.yml`).
- **Asset Isolation & Build Staging**: The workflow stages production-verified frontend assets (`index.html`, `documents.html`, `test.html`, `404.html`, `styles.css`, `script.js`, `documents.js`, `manifest.json`, `icon.svg`, `favicon.ico`, `robots.txt`, `sitemap.xml`, `.nojekyll`) into a sanitized `_site/` distribution bundle before artifact upload.
- **Backend & Database Protection**: The staging workflow guarantees that SQLite databases (`avsar.db`), spreadsheets, and development server files remain strictly internal and are never exposed over the public Pages CDN.
- **Sub-Route Resilience**: Custom `404.html` handles invalid paths and deep links with graceful countdown redirects and branded recovery navigation.
- **Crawler & Indexing Support**: Configured with production `robots.txt` and XML `sitemap.xml` referencing canonical URLs.
- **Favicon Integrity**: Multi-resolution `favicon.ico` and high-res vector `icon.svg` linked with standard alternate and touch-icon meta tags across all pages.

## 🤝 Contributing

Contributions are welcome — especially verified scholarship additions or Saathi knowledge improvements. See [CONTRIBUTING.md](CONTRIBUTING.md) for data standards, schema format, and PR process.

---
## 🔐 Live Google OAuth & Gmail Sign-In Notification Setup

Avsar requires genuine Google OAuth authentication (`accounts.google.com`) via Google Identity Services and supports sending a real sign-in confirmation email to the signed-in user's Gmail inbox via a free **Google Apps Script Web App** ([google-apps-script/Code.gs](google-apps-script/Code.gs)).

1. **Create a Google OAuth 2.0 Web Client ID**:
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure the OAuth consent screen and create an **OAuth client ID** of type **Web application**.
   - Add your live origin under **Authorized JavaScript origins** (e.g., `https://avishrey-beep.github.io` and `http://localhost:3000`).
2. **Deploy the Gmail Notifier Web App ([google-apps-script/Code.gs](google-apps-script/Code.gs))**:
   - Open [script.google.com](https://script.google.com), create a new project, and paste the contents of `google-apps-script/Code.gs`.
   - Click **Deploy -> New deployment -> Web app**, set **Execute as** to `Me` (your Gmail account) and **Who has access** to `Anyone`, authorize Gmail permissions, and copy the `/exec` Web App URL.
3. **Publish Configuration**:
   - Paste your Client ID into `<meta name="google-signin-client_id" content="...">` and your Apps Script `/exec` URL into `<meta name="avsar-login-mailer-url" content="...">` inside `index.html`, then commit and push to `main` (or use the in-app **Configure Google OAuth & Gmail Alerts** modal for browser-local testing).

---
## 🏁 Quick Start & Local Development

```bash
# Clone the repository
git clone https://github.com/avishrey-beep/AVVSAR.git

# Navigate into the project directory
cd AVVSAR

# Open directly in any modern browser
# On Windows:
start index.html

# ...or run with a local static web server
npx serve .
```

---

## 🧪 Verification & Automated Testing

Avsar includes an automated client-side test suite located at [test.html](test.html) verifying:
- **Catalog Integrity**: Completeness of the `SCHOLARSHIPS` database schema and formatted amounts/deadlines.
- **Identifier Collision Safety**: Global uniqueness of all scholarship identifiers.
- **Boundary Condition Resilience**: Zero-score and zero-income edge case handling in `computeMatches()`.
- **Saathi Intelligence**: Conversational fallback safety and keyword resolution for bonafide certificates, biometric authentication, and gap affidavits.
- **Documentation Prerequisites**: Mandatory verification checklists and non-empty prerequisite lists across all listed schemes.
- **Google OAuth & Gmail Mailer Safety**: Validates Google Cloud Web Client IDs, Google Identity JWT issuers and `email_verified` claims, Apps Script `/exec` URLs, and strict OAuth-only session enforcement.

To execute the test suite:
```bash
# Start local server
node server.js

# Open test runner in your browser:
# http://localhost:3000/test.html
```

---

## 📜 Disclaimer

Scholarship information presented within this prototype is illustrative and curated for educational and testing purposes. Always verify final application dates, quota criteria, and documentation on the respective official government and institutional scholarship portals before submitting applications.

---

<div align="center">

Made with ❤️ by [Shreyansh Srivastava (@avishrey-beep)](https://github.com/avishrey-beep)

</div>
