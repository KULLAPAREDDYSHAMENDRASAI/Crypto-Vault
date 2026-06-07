# CryptoVault 🔐

CryptoVault is a secure file storage application that combines client-side encryption with AI-powered Face Identity verification. The application follows a zero-knowledge architecture, ensuring that only the user can access their files.

## Features

* 🔒 AES-256-GCM file encryption
* 👤 AI-powered Face Identity verification
* 🔑 Password-based key derivation (PBKDF2)
* 📂 Secure file upload and download
* 🛡️ Zero-Knowledge Architecture
* ⚡ Built with React, TypeScript, Vite, and Express
* 💾 SQLite database for metadata storage

## Security Architecture

### Encryption

* Algorithm: AES-256-GCM
* Key Derivation: PBKDF2-HMAC-SHA256
* Key Length: 256-bit
* Iterations: 100,000
* Unique IV generated for every file

### Authentication

1. User registers with a username and Face ID reference image.
2. During login, a live image is captured.
3. AI compares the live image with the stored reference image.
4. Access is granted only if the confidence score exceeds the required threshold.

### Zero-Knowledge Design

* Files are encrypted before being uploaded.
* Passwords are never stored on the server.
* Encryption keys remain on the client side.
* Server stores only encrypted data.

## Tech Stack

### Frontend

* React 19
* TypeScript
* Vite
* Tailwind CSS
* Lucide React

### Backend

* Express.js
* SQLite (better-sqlite3)

### AI Integration

* Google Gemini API

## Installation

### Clone the Repository

```bash
git clone https://github.com/your-username/CryptoVault.git
cd CryptoVault
```

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file:

```env
GEMINI_API_KEY=your_api_key_here
```

### Run Development Server

```bash
npm run dev
```

### Build for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Project Structure

```text
CryptoVault/
├── App.tsx
├── main.tsx
├── server.ts
├── index.css
├── package.json
├── vite.config.ts
├── SECURITY.md
└── README.md
```

## Future Improvements

* Multi-device synchronization
* End-to-end encrypted sharing
* Audit logging
* Multi-factor authentication options
* Cloud storage integration

## Disclaimer

This project is intended for educational and research purposes. Always perform a security review before using it in a production environment.

## License

MIT License
