

 <div align="center">

![LeafLink brand and farmer-first traceability](public/brand/readme-hero.png)

# LeafLink 🌱

### Every leaf has a story. Now it has a record.

**A digital traceability platform built to connect tea growers, their harvests, and buyers through transparent records.**

<p align="center">
  <a href="https://tanstack-start-ts.vayora-web-studio.workers.dev">
    <img src="https://img.shields.io/badge/🌐_LIVE_DEMO-EXPLORE_LEAFLINK-15803D?style=for-the-badge" alt="Live Demo">
  </a>
</p>

<br />

[![GitHub Repository](https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github)](https://github.com/rounak2904/leaflink-ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-Deployment-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)

<br />

**[Explore Repository](https://github.com/rounak2904/leaflink-ai) · [Report an Issue](https://github.com/rounak2904/leaflink-ai/issues)**

</div>

---

## 🌿 About LeafLink

Tea production depends on trust. Growers need a better way to maintain records, while buyers need greater visibility into where their tea comes from and how it was produced.

**LeafLink** is a farmer-first digital traceability platform designed with small tea growers in North Bengal in mind.

It brings pesticide-label information extraction, plot-based records, harvest traceability and QR-enabled digital passports into one connected experience.

Our goal is simple:

> Make every tea lot easier to trace, every record easier to maintain, and every transaction more transparent.

## ✨ Core Features

| Feature | Description |
|---|---|
| 📸 **AI Label Scanner** | Extracts pesticide product information from bottle-label photographs. |
| 🔎 **Product Matching** | Compares extracted product details against available catalogue entries. |
| 🌱 **My Plots** | Organises grower and plot information. |
| 🧾 **Spray Records** | Maintains plot-based pesticide application records. |
| 📦 **Digital Leaf Passport** | Creates QR-accessible traceability pages for tea lots. |
| 🛒 **Marketplace** | Allows buyers to explore available tea lots. |
| 🤝 **Buyer Enquiries** | Provides an interface for buyers to contact growers about lots. |
| 🌐 **Bilingual Experience** | Supports an English and Bengali interface. |

## 🔄 How It Works

```mermaid
flowchart TD
    A["🌿 Tea Grower"] --> B["📸 Scan Pesticide Label"]
    B --> C["🤖 AI Information Extraction"]
    C --> D["🔎 Product Identity Matching"]
    D --> E["✅ Grower Reviews Information"]
    E --> F["🧾 Plot-based Spray Record"]
    A --> G["📦 Create Tea Lot"]
    F --> H["🌱 Plot Record History"]
    G --> I["🔗 QR Leaf Passport"]
    I --> J["🛒 Buyer Views Lot"]
    J --> K["🤝 Buyer Enquiry"]
```

## 🧠 AI-Powered Label Intelligence

LeafLink uses AI-assisted image understanding to extract structured information from pesticide labels.

The scanner is designed to identify:

- Product and brand name
- Manufacturer
- Active ingredients
- Strength and concentration
- Formulation
- Registration number, when readable

The system separates **product identity matching** from **regulatory verification**.

An extracted product name or a catalogue match does not automatically establish regulatory approval. Unknown, incomplete or unreviewed information remains marked **CHECK NEEDED**.

> LeafLink is a traceability and recordkeeping platform. It is not a pesticide certification authority, laboratory testing service or substitute for official regulatory verification.

## 🏗️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript |
| Application Framework | TanStack Start |
| Build Tool | Vite |
| Backend & Database | Supabase, PostgreSQL |
| AI Integration | Google Gemini, optional Groq fallback |
| QR Generation | QR-based digital passport system |
| Deployment Target | Cloudflare Workers, Nitro |

## 📂 Project Structure

```text
leaflink-ai/
│
├── public/
│   ├── brand/
│   └── ...
│
├── src/
│   ├── lib/
│   │   ├── scan-label.server.ts
│   │   ├── scan-label.types.ts
│   │   └── ...
│   │
│   ├── routes/
│   │   ├── api.scan-label.ts
│   │   └── ...
│   │
│   └── test/
│
├── assets/
├── package.json
├── pnpm-lock.yaml
└── README.md
```

## 🚀 Getting Started

### Prerequisites

- Node.js
- pnpm
- A Supabase project
- A Google Gemini API key

### 1. Clone the repository

```bash
git clone https://github.com/rounak2904/leaflink-ai.git
```

### 2. Navigate into the project

```bash
cd leaflink-ai
```

### 3. Install dependencies

```bash
pnpm install
```

### 4. Configure environment variables

Create a local `.env` file using the environment variable names expected by the application.

Configure:

- Supabase project URL
- Supabase publishable key
- Gemini API key
- Groq API key (optional fallback)

**Security:** Never commit `.env` files or expose private AI provider keys in frontend code.

### 5. Start the development server

```bash
pnpm dev
```

Open the local URL displayed in your terminal.

## 🧪 Development & Verification

Run the following commands:

```bash
# Run tests
pnpm run test

# TypeScript validation
pnpm exec tsc --noEmit

# Production build
pnpm run build
```

## 🛡️ Data Integrity & Trust

Trust is central to LeafLink's design.

- Product extraction and regulatory verification are separate processes.
- Unknown products are not automatically marked approved.
- Unverified catalogue candidates remain distinguishable from reviewed entries.
- QR passport pages are designed to share relevant traceability information without exposing private grower contact details.
- AI extraction results should be reviewed before they become records.

## 🗺️ Project Direction

LeafLink is being developed around four major areas:

- **Digital traceability:** Connect growers, plots and tea lots.
- **Pesticide recordkeeping:** Make application records easier to maintain.
- **Transparent marketplaces:** Improve buyer visibility into available lots.
- **Verified information:** Build a governed catalogue supported by authoritative sources and review workflows.

## 🤝 Contributing

Ideas, feedback and discussions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Open a pull request with a clear description.

For bugs and suggestions, use [GitHub Issues](https://github.com/rounak2904/leaflink-ai/issues).

## 📌 Project Status

LeafLink is an actively developed MVP. Some catalogue, regulatory-verification and production workflows are still under development. Features and data should not be interpreted as regulatory certification.

---

<div align="center">

### Built with 🌱 for the people behind every leaf.

**LeafLink — Every leaf has a story. Now it has a record.**

<br />

[GitHub](https://github.com/rounak2904/leaflink-ai) · [Issues](https://github.com/rounak2904/leaflink-ai/issues)

</div>
