import React, { useState, useRef, useEffect } from 'react';
import { Upload, FileVideo, Hash, Type, Sparkles, Download, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

type Step = 'idle' | 'uploading' | 'analyzing' | 'generating' | 'compositing' | 'ready' | 'error';

const PIPELINE_STEPS: Step[] = ['uploading', 'analyzing', 'generating', 'compositing'];

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [episodeNumber, setEpisodeNumber] = useState('');
  const [episodeTitle, setEpisodeTitle] = useState('');
  const [status, setStatus] = useState<Step>('idle');
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [hasDefaultLogo, setHasDefaultLogo] = useState(false);
  const [aiMode, setAiMode] = useState<'local' | 'gemini'>('local');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const progressTimer = useRef<number | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data) => {
        setHasDefaultLogo(!!data.defaultLogo);
        setAiMode(data.mode === 'gemini' ? 'gemini' : 'local');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (progressTimer.current) window.clearInterval(progressTimer.current);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const startProgressSimulation = () => {
    if (progressTimer.current) window.clearInterval(progressTimer.current);
    let idx = 0;
    setStatus(PIPELINE_STEPS[0]);
    const stepMs = aiMode === 'local' ? 2500 : 8000;
    progressTimer.current = window.setInterval(() => {
      idx = Math.min(idx + 1, PIPELINE_STEPS.length - 1);
      setStatus(PIPELINE_STEPS[idx]);
      if (idx >= PIPELINE_STEPS.length - 1 && progressTimer.current) {
        window.clearInterval(progressTimer.current);
        progressTimer.current = null;
      }
    }, stepMs);
  };

  const stopProgressSimulation = () => {
    if (progressTimer.current) {
      window.clearInterval(progressTimer.current);
      progressTimer.current = null;
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (selected.size > 100 * 1024 * 1024) {
        setError('Video is larger than 100MB. Compress it or raise MAX_UPLOAD_MB in .env.');
        return;
      }
      setFile(selected);
      setError(null);
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      setLogoFile(selected);
      if (logoPreview) URL.revokeObjectURL(logoPreview);
      setLogoPreview(URL.createObjectURL(selected));
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !episodeNumber || !episodeTitle) {
      setError('Please fill in episode fields and upload a video.');
      return;
    }
    if (!logoFile && !hasDefaultLogo) {
      setError('Upload a logo, or place assets/logo.png as the default logo.');
      return;
    }

    setError(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }
    startProgressSimulation();

    const formData = new FormData();
    formData.append('video', file);
    if (logoFile) formData.append('logo', logoFile);
    formData.append('episodeNumber', episodeNumber);
    formData.append('episodeTitle', episodeTitle);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10 * 60 * 1000);

    try {
      const response = await fetch('/api/process', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text();
        let errorMessage = 'Failed to process video';
        try {
          const errData = JSON.parse(text);
          errorMessage = errData.error || errorMessage;
        } catch {
          errorMessage = `Server error (${response.status}): ${text.substring(0, 120)}`;
        }
        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      setDownloadUrl(url);
      stopProgressSimulation();
      setStatus('ready');
    } catch (err: any) {
      console.error(err);
      stopProgressSimulation();
      if (err?.name === 'AbortError') {
        setError('Request timed out after 10 minutes. Try a shorter clip or check your Gemini key/quota.');
      } else {
        setError(err.message || 'Unexpected error');
      }
      setStatus('error');
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const steps = [
    { id: 'uploading', label: 'Uploading Footage', icon: Upload },
    {
      id: 'analyzing',
      label: aiMode === 'local' ? 'Picking Mid-Clip Frame' : 'Analyzing Frame Selection',
      icon: FileVideo,
    },
    {
      id: 'generating',
      label: aiMode === 'local' ? 'Loading Local Background' : 'Generating Spirit Background',
      icon: Sparkles,
    },
    { id: 'compositing', label: 'Compositing Layouts', icon: Type },
  ] as const;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-purple-500/30">
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/20 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-900/20 blur-[120px] rounded-full" />
      </div>

      <main className="relative z-10 max-w-4xl mx-auto px-6 py-12">
        <header className="mb-12 text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center justify-center gap-2 mb-4"
          >
            <span className="inline-block px-3 py-1 rounded-full border border-purple-500/30 bg-purple-500/10 text-purple-300 text-xs font-medium tracking-widest uppercase">
              Michelle J. Lamont
            </span>
            <span
              className={`inline-block px-3 py-1 rounded-full border text-xs font-medium tracking-widest uppercase ${
                aiMode === 'local'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              {aiMode === 'local' ? 'Local mode · no API key' : 'Gemini mode'}
            </span>
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-5xl md:text-6xl font-bold tracking-tighter mb-4 bg-gradient-to-b from-white to-white/60 bg-clip-text text-transparent"
          >
            The Podcast Automator
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="text-zinc-400 text-lg max-w-xl mx-auto"
          >
            Transform raw footage into high-converting promotional assets for Manifesting Miracles.
          </motion.p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-2 space-y-6">
            <motion.form
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 }}
              onSubmit={handleSubmit}
              className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-8 space-y-6 backdrop-blur-sm"
            >
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-300 flex items-center gap-2">
                  <FileVideo className="w-4 h-4" /> Raw Footage (.mp4)
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                    file ? 'border-purple-500/50 bg-purple-500/5' : 'border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/50'
                  }`}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept="video/mp4,video/quicktime,video/webm"
                    className="hidden"
                  />
                  {file ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-12 h-12 rounded-full bg-purple-500/20 flex items-center justify-center">
                        <CheckCircle2 className="w-6 h-6 text-purple-400" />
                      </div>
                      <span className="text-zinc-200 font-medium">{file.name}</span>
                      <span className="text-zinc-500 text-xs">Click to change video</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-12 h-12 rounded-full bg-zinc-800 flex items-center justify-center">
                        <Upload className="w-6 h-6 text-zinc-400" />
                      </div>
                      <span className="text-zinc-400">Drop video here or click to browse</span>
                      <span className="text-zinc-600 text-xs">MP4 recommended, up to 100MB</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-1 space-y-2">
                  <label className="text-sm font-medium text-zinc-300 flex items-center gap-2">
                    <Hash className="w-4 h-4" /> Ep #
                  </label>
                  <input
                    type="text"
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(e.target.value)}
                    placeholder="124"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 outline-none transition-all"
                  />
                </div>
                <div className="sm:col-span-3 space-y-2">
                  <label className="text-sm font-medium text-zinc-300 flex items-center gap-2">
                    <Type className="w-4 h-4" /> Episode Title
                  </label>
                  <input
                    type="text"
                    value={episodeTitle}
                    onChange={(e) => setEpisodeTitle(e.target.value)}
                    placeholder="The Science of Manifestation"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-2.5 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 outline-none transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={status !== 'idle' && status !== 'ready' && status !== 'error'}
                className="w-full bg-white text-black font-bold py-4 rounded-xl hover:bg-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(255,255,255,0.1)]"
              >
                {status === 'idle' || status === 'ready' || status === 'error' ? (
                  <>
                    <Sparkles className="w-5 h-5" />
                    Generate Assets
                  </>
                ) : (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Processing...
                  </>
                )}
              </button>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center gap-3"
                >
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  {error}
                </motion.div>
              )}
            </motion.form>
          </div>

          <div className="space-y-6">
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.4 }}
              className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 backdrop-blur-sm"
            >
              <h3 className="text-xs font-bold uppercase tracking-widest text-zinc-500 mb-4 flex items-center gap-2">
                <Sparkles className="w-3 h-3" /> Podcast Logo
              </h3>
              <div
                onClick={() => logoInputRef.current?.click()}
                className={`aspect-square rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center cursor-pointer transition-all ${
                  logoFile || hasDefaultLogo
                    ? 'border-purple-500/50 bg-purple-500/5'
                    : 'border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/50'
                }`}
              >
                <input
                  type="file"
                  ref={logoInputRef}
                  onChange={handleLogoChange}
                  accept="image/*"
                  className="hidden"
                />
                {logoFile && logoPreview ? (
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-20 h-20 rounded-full bg-purple-500/20 flex items-center justify-center mb-2 overflow-hidden">
                      <img
                        src={logoPreview}
                        alt="Logo Preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <span className="text-zinc-200 text-xs font-medium truncate max-w-[150px]">{logoFile.name}</span>
                    <span className="text-zinc-500 text-[10px]">Click to change logo</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center mb-2">
                      <Upload className="w-6 h-6 text-zinc-400" />
                    </div>
                    <span className="text-zinc-400 text-sm">
                      {hasDefaultLogo ? 'Using assets/logo.png' : 'Upload Logo'}
                    </span>
                    <span className="text-zinc-600 text-[10px]">
                      {hasDefaultLogo ? 'Click to override default' : 'PNG or JPG supported'}
                    </span>
                  </div>
                )}
              </div>
            </motion.div>

            <AnimatePresence>
              {(status !== 'idle' || downloadUrl) && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 backdrop-blur-sm"
                >
                  <h3 className="text-xs font-bold uppercase tracking-widest text-zinc-500 mb-6">Pipeline Status</h3>

                  {status === 'ready' ? (
                    <div className="text-center py-4">
                      <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                        <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                      </div>
                      <h4 className="text-lg font-bold text-white mb-2">Assets Ready!</h4>
                      <p className="text-zinc-400 text-sm mb-6">Two high-resolution layouts generated successfully.</p>
                      <a
                        href={downloadUrl!}
                        download={`podcast-assets-${episodeNumber}.zip`}
                        className="inline-flex items-center gap-2 bg-emerald-500 text-white px-6 py-3 rounded-xl font-bold hover:bg-emerald-600 transition-all"
                      >
                        <Download className="w-5 h-5" />
                        Download ZIP
                      </a>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {steps.map((step, idx) => {
                        const currentIdx = PIPELINE_STEPS.indexOf(status);
                        const isCompleted = status === 'error' ? false : currentIdx > idx;
                        const isActive = status === step.id;

                        return (
                          <div key={step.id} className="flex items-center gap-4">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                                isCompleted
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : isActive
                                    ? 'bg-purple-500/20 text-purple-400 animate-pulse'
                                    : 'bg-zinc-800 text-zinc-600'
                              }`}
                            >
                              {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : <step.icon className="w-4 h-4" />}
                            </div>
                            <div className="flex-1">
                              <div className={`text-sm font-medium ${isActive ? 'text-white' : 'text-zinc-500'}`}>
                                {step.label}
                              </div>
                              {isActive && (
                                <div className="h-1 w-full bg-zinc-800 rounded-full mt-2 overflow-hidden">
                                  <motion.div
                                    initial={{ x: '-100%' }}
                                    animate={{ x: '100%' }}
                                    transition={{ repeat: Infinity, duration: 1.5, ease: 'linear' }}
                                    className="h-full w-1/2 bg-purple-500"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <footer className="mt-20 pt-8 border-t border-zinc-800 text-center text-zinc-600 text-xs">
          <p>© 2026 Michelle J. Lamont • Manifesting Miracles Automation Engine</p>
        </footer>
      </main>
    </div>
  );
}
