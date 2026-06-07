import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Shield, 
  Lock, 
  Unlock, 
  File as FileIcon, 
  Upload, 
  Download, 
  Trash2, 
  Fingerprint, 
  Key,
  Plus,
  X,
  Loader2,
  ChevronRight,
  HardDrive,
  ShieldCheck,
  Camera,
  Scan,
  RefreshCcw,
  UserCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Webcam from 'react-webcam';
import { GoogleGenAI } from "@google/genai";
import { deriveKey, encryptFile, decryptData, base64ToArrayBuffer, arrayBufferToBase64 } from './lib/crypto';
import { cn } from './lib/utils';

interface VaultFile {
  id: string;
  name: string;
  created_at: string;
  iv: string;
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [user, setUser] = useState<{ id: string; username: string } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const webcamRef = useRef<Webcam>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user) {
      fetchFiles();
    }
  }, [user]);

  const fetchFiles = async () => {
    try {
      const res = await fetch('/api/files', {
        headers: { 'x-user-id': user!.id }
      });
      const data = await res.json();
      setFiles(data);
    } catch (err) {
      console.error('Failed to fetch files', err);
    }
  };

  const capture = useCallback(() => {
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) {
      setCapturedImage(imageSrc);
      setShowCamera(false);
    }
  }, [webcamRef]);

  const verifyFace = async (currentImage: string | null, referenceImage: string | null): Promise<boolean> => {
    if (!currentImage || !referenceImage) {
      console.error('Missing image data for verification');
      return false;
    }

    try {
      const currentData = currentImage.includes(',') ? currentImage.split(',')[1] : currentImage;
      const referenceData = referenceImage.includes(',') ? referenceImage.split(',')[1] : referenceImage;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { text: "Are these two images of the same person? Respond with a JSON object: { \"match\": true/false, \"confidence\": 0-1 }. Only return JSON." },
            { inlineData: { mimeType: "image/jpeg", data: currentData } },
            { inlineData: { mimeType: "image/jpeg", data: referenceData } }
          ]
        },
        config: { responseMimeType: "application/json" }
      });

      const result = JSON.parse(response.text || '{}');
      return result.match === true && result.confidence > 0.7;
    } catch (err) {
      console.error('Face verification error', err);
      return false;
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capturedImage) {
      setShowCamera(true);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (isRegistering) {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, faceIdRef: capturedImage })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        
        setIsRegistering(false);
        setCapturedImage(null);
        setError('Registration successful! Please login with Face ID.');
      } else {
        // Login flow
        const refRes = await fetch('/api/auth/login/get-ref', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username })
        });
        const refData = await refRes.json();
        if (refData.error) throw new Error(refData.error);
        if (!refData.faceIdRef) throw new Error('No Face ID found for this account. Please go to "Register" and use the same username to link your Face ID.');

        const isMatch = await verifyFace(capturedImage, refData.faceIdRef);
        if (isMatch) {
          const salt = new TextEncoder().encode(username);
          const key = await deriveKey(password, salt);
          setMasterKey(key);
          setUser({ id: refData.userId, username });
        } else {
          setError('Face Identity verification failed. Please try again.');
          setCapturedImage(null);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !masterKey || !user) return;

    setUploading(true);
    try {
      const { encryptedData, iv } = await encryptFile(file, masterKey);
      
      await fetch('/api/files/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-user-id': user.id,
          'x-file-name': file.name,
          'x-iv': arrayBufferToBase64(iv)
        },
        body: encryptedData
      });

      fetchFiles();
    } catch (err) {
      console.error('Upload failed', err);
      setError('Encryption or upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (file: VaultFile) => {
    if (!masterKey) return;

    try {
      const res = await fetch(`/api/files/${file.id}`);
      const encryptedData = await res.arrayBuffer();
      const iv = base64ToArrayBuffer(file.iv);

      const decryptedData = await decryptData(encryptedData, masterKey, new Uint8Array(iv));
      
      const blob = new Blob([decryptedData]);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download failed', err);
      setError('Decryption failed. Is your password correct?');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/files/${id}`, { method: 'DELETE' });
      fetchFiles();
    } catch (err) {
      console.error('Delete failed', err);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 vault-grid">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md glass-panel p-8 rounded-2xl shadow-2xl"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center mb-4 border border-emerald-500/20">
              <Shield className="w-8 h-8 text-emerald-500" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">CryptoVault</h1>
            <p className="text-zinc-400 text-sm mt-1">AI Face Identity Protected</p>
          </div>

          {showCamera ? (
            <div className="space-y-4">
              <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-zinc-800">
                <Webcam
                  audio={false}
                  ref={webcamRef}
                  screenshotFormat="image/jpeg"
                  className="w-full h-full object-cover"
                  videoConstraints={{ facingMode: "user" }}
                  mirrored={true}
                  disablePictureInPicture={true}
                  forceScreenshotSourceSize={false}
                  imageSmoothing={true}
                  onUserMedia={() => {}}
                  onUserMediaError={() => {}}
                  screenshotQuality={1}
                />
                <div className="absolute inset-0 border-2 border-emerald-500/30 rounded-xl pointer-events-none">
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 border-2 border-emerald-500 rounded-full opacity-50" />
                </div>
              </div>
              <button 
                onClick={capture}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg transition-all flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                Capture Identity
              </button>
              <button 
                onClick={() => setShowCamera(false)}
                className="w-full text-zinc-500 text-xs hover:text-white"
              >
                Cancel
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-1.5">Username</label>
                <div className="relative">
                  <input 
                    type="text" 
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
                    placeholder="Enter username"
                    required
                  />
                  <ShieldCheck className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-1.5">Vault Password</label>
                <div className="relative">
                  <input 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all"
                    placeholder="Used for encryption"
                    required
                  />
                  <Key className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                </div>
              </div>

              <div className="flex flex-col items-center gap-3 py-2">
                {capturedImage ? (
                  <div className="relative group">
                    <img src={capturedImage} className="w-24 h-24 rounded-full object-cover border-2 border-emerald-500 shadow-lg shadow-emerald-500/20" />
                    <button 
                      type="button"
                      onClick={() => setCapturedImage(null)}
                      className="absolute -top-1 -right-1 bg-zinc-900 border border-zinc-800 rounded-full p-1 text-zinc-400 hover:text-white"
                    >
                      <RefreshCcw className="w-3 h-3" />
                    </button>
                    <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 bg-emerald-500 text-[8px] font-bold px-2 py-0.5 rounded-full text-white uppercase tracking-widest">Captured</div>
                  </div>
                ) : (
                  <button 
                    type="button"
                    onClick={() => setShowCamera(true)}
                    className="w-24 h-24 rounded-full border-2 border-dashed border-zinc-800 flex flex-col items-center justify-center gap-1 text-zinc-500 hover:border-emerald-500/50 hover:text-emerald-500 transition-all group"
                  >
                    <Scan className="w-6 h-6 group-hover:scale-110 transition-transform" />
                    <span className="text-[10px] uppercase font-bold tracking-tighter">Face ID</span>
                  </button>
                )}
              </div>

              {error && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">
                  {error}
                </div>
              )}

              <button 
                type="submit" 
                disabled={loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                {isRegistering ? 'Register Face Identity' : 'Verify & Unlock'}
              </button>

              <div className="text-center pt-2">
                <button 
                  type="button"
                  onClick={() => setIsRegistering(!isRegistering)}
                  className="text-xs text-zinc-500 hover:text-emerald-400 transition-colors"
                >
                  {isRegistering ? 'Already have an account? Login' : 'New user? Setup AI Face Identity'}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col vault-grid">
      {/* Header */}
      <header className="glass-panel border-t-0 border-x-0 px-6 py-4 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center border border-emerald-500/20">
            <Shield className="w-5 h-5 text-emerald-500" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white leading-none">CryptoVault</h2>
            <div className="flex items-center gap-1.5 mt-1">
              <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
              <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold">Face ID Verified: {user.username}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={() => {
              setUser(null);
              setMasterKey(null);
              setCapturedImage(null);
            }}
            className="text-xs font-semibold text-zinc-400 hover:text-white flex items-center gap-2 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Vault
          </button>
        </div>
      </header>

      <main className="flex-1 p-6 max-w-6xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar / Stats */}
        <div className="lg:col-span-3 space-y-6">
          <div className="glass-panel rounded-2xl p-5">
            <div className="flex items-center gap-3 mb-4">
              <HardDrive className="w-4 h-4 text-emerald-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Vault Status</h3>
            </div>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-500 uppercase">Encryption</span>
                  <span className="text-emerald-500 font-mono">AES-256-GCM</span>
                </div>
                <div className="h-1 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 w-full" />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-500 uppercase">Files Stored</span>
                  <span className="text-white font-mono">{files.length}</span>
                </div>
              </div>
            </div>
          </div>

          <button 
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-2xl transition-all flex flex-col items-center justify-center gap-2 shadow-lg shadow-emerald-900/20 disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
              <Plus className="w-6 h-6" />
            )}
            <span className="text-xs uppercase tracking-widest">Encrypt & Upload</span>
          </button>
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileUpload} 
            className="hidden" 
          />
        </div>

        {/* File List */}
        <div className="lg:col-span-9">
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/30">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Encrypted Files</h3>
              <div className="flex gap-2">
                <div className="w-2 h-2 rounded-full bg-zinc-700" />
                <div className="w-2 h-2 rounded-full bg-zinc-700" />
                <div className="w-2 h-2 rounded-full bg-zinc-700" />
              </div>
            </div>

            <div className="divide-y divide-zinc-800">
              <AnimatePresence mode="popLayout">
                {files.length === 0 ? (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="p-12 flex flex-col items-center justify-center text-center"
                  >
                    <div className="w-12 h-12 bg-zinc-800/50 rounded-full flex items-center justify-center mb-4">
                      <FileIcon className="w-6 h-6 text-zinc-600" />
                    </div>
                    <p className="text-sm text-zinc-500">Your vault is empty.<br/>Upload files to encrypt them with AES-256.</p>
                  </motion.div>
                ) : (
                  files.map((file) => (
                    <motion.div 
                      key={file.id}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="group px-6 py-4 flex items-center justify-between hover:bg-zinc-800/30 transition-colors"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-zinc-800 rounded-lg flex items-center justify-center group-hover:bg-emerald-500/10 transition-colors">
                          <FileIcon className="w-5 h-5 text-zinc-500 group-hover:text-emerald-500 transition-colors" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-white">{file.name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-zinc-500 font-mono">{new Date(file.created_at).toLocaleDateString()}</span>
                            <span className="text-[10px] text-zinc-500">•</span>
                            <div className="flex items-center gap-1">
                              <Unlock className="w-2.5 h-2.5 text-emerald-500" />
                              <span className="text-[10px] text-emerald-500 uppercase font-bold tracking-tighter">Encrypted</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button 
                          onClick={() => handleDownload(file)}
                          className="p-2 hover:bg-zinc-700 rounded-lg text-zinc-400 hover:text-white transition-all"
                          title="Decrypt & Download"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button 
                          onClick={() => handleDelete(file.id)}
                          className="p-2 hover:bg-red-500/10 rounded-lg text-zinc-400 hover:text-red-400 transition-all"
                          title="Delete Permanently"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Info */}
      <footer className="p-6 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-zinc-900/50 border border-zinc-800 rounded-full">
          <ShieldCheck className="w-3 h-3 text-emerald-500" />
          <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold">AI Face Identity • Zero-Knowledge Architecture</span>
        </div>
      </footer>
    </div>
  );
}
