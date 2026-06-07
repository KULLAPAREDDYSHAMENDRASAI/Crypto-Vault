# CryptoVault Security Architecture

This document provides a detailed technical overview of the security measures implemented in CryptoVault. The application is designed with a **Zero-Knowledge Architecture**, ensuring that your data remains private and accessible only to you.

---

## 1. Zero-Knowledge Philosophy
In a Zero-Knowledge system, the service provider (the server) has zero knowledge of the data being stored. 
- **No Plaintext Storage**: Files are encrypted on the client side before being sent to the server.
- **No Password Storage**: Your master password is never transmitted to or stored on the server.
- **No Key Storage**: The encryption keys are derived locally and exist only in your browser's memory during an active session.

---

## 2. Key Derivation (PBKDF2)
To transform your human-readable password into a cryptographically strong key, we use **PBKDF2** (Password-Based Key Derivation Function 2).

### Technical Specifications:
- **Algorithm**: `PBKDF2-HMAC-SHA256`
- **Iterations**: `100,000`
- **Key Length**: `256 bits`
- **Salt**: We use a unique salt derived from your username. This prevents "Rainbow Table" attacks where hackers use pre-computed lists of common passwords.

### Why 100,000 Iterations?
Iterations are a "work factor." They make brute-force attacks computationally expensive. While 100,000 is the current industry standard for a balance between speed and security, it can be increased to further harden the system at the cost of login speed.

---

## 3. File Encryption (AES-256-GCM)
Once a key is derived, files are encrypted using **AES-256-GCM** (Advanced Encryption Standard in Galois/Counter Mode).

### Why AES-GCM?
1. **Confidentiality**: AES-256 is the gold standard for encryption, trusted by governments worldwide.
2. **Integrity (Authentication)**: The "GCM" mode provides an authentication tag. If even a single bit of the encrypted file is tampered with on the server, the decryption will fail, alerting you to the breach.
3. **Initialization Vector (IV)**: Every file uses a unique, random 12-byte IV. This ensures that if you upload the same file twice, the encrypted outputs will look completely different.

---

## 4. AI Face Identity (MFA)
CryptoVault uses a custom Multi-Factor Authentication (MFA) layer powered by **Gemini 3 Flash**.

### How it Works:
1. **Reference Capture**: During registration, a reference image of the user is captured and stored.
2. **Real-time Verification**: Upon login, the AI compares a live camera feed against the stored reference.
3. **Confidence Threshold**: The system requires a >70% confidence match from the AI model to proceed.

**Note**: Face Identity acts as a secondary verification layer. It does *not* replace the Master Password, which is the only thing capable of deriving the actual decryption key.

---

## 5. Threat Model & Mitigations

| Threat | Mitigation |
| :--- | :--- |
| **Server Breach** | Attackers only get encrypted "blobs" and IVs. Without your password, the data is useless. |
| **Database Leak** | Usernames and Face ID references are stored, but no passwords or encryption keys. |
| **Brute-Force** | PBKDF2 iterations slow down guessing attempts significantly. |
| **Tampering** | AES-GCM authentication tags detect any modification of stored files. |
| **Phishing** | Face Identity verification ensures that even if a password is stolen, the attacker needs your physical presence. |

---

## 6. Technical Implementation Details
The core cryptographic logic can be found in:
- `src/lib/crypto.ts`: Handles Web Crypto API calls.
- `src/App.tsx`: Manages the authentication flow and AI verification.
- `server.ts`: Handles the storage of encrypted data.
