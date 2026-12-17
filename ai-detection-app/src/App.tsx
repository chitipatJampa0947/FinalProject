import { useState, useEffect, useRef, useCallback } from 'react';
import { Sun, Moon } from 'lucide-react';
import bgBento from './assets/bg_bento.png';
import { Modal } from './components/common/Modal';
import { Toast, type ToastVariant } from './components/common/Toast';
import { ModelLoader } from './components/common/ModelLoader';
import { DetectionResult } from './components/detection/DetectionResult';
import { TextInputBox } from './components/detection/TextInputBox';
import { AdminGateway } from './components/admin/AdminGateway';
import { FeedbackChallenge } from './components/common/FeedbackChallenge';
import { useAIInference } from './hooks/useAIInference';
import type { InferenceMode } from './inference/contract';
import { backendConfig } from './lib/supabaseClient';
import { secureFeedbackPayload, submitFeedback } from './security/feedbackTransport';

type ExpectedLabel = 'Human' | 'AI';

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('theme');
      // Whitelist — a corrupted/legacy value would otherwise become a bogus
      // class on <html>.
      if (stored === 'light' || stored === 'dark') return stored;
    }
    return 'light';
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isToastVisible, setIsToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVariant, setToastVariant] = useState<ToastVariant>('success');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expectedLabel, setExpectedLabel] = useState<ExpectedLabel | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(true);
  const [challenge, setChallenge] = useState('');
  const [challengeVersion, setChallengeVersion] = useState(0);
  const [feedbackConsent, setFeedbackConsent] = useState(false);
  const [verificationError, setVerificationError] = useState(false);
  const config = backendConfig();
  const challengeError = useCallback(() => { setChallenge(''); setVerificationError(true); }, []);
  const [inputText, setInputText] = useState('');
  const [inferenceMode, setInferenceMode] = useState<InferenceMode>('truncation');
  const submittingRef = useRef(false);
  const {
    isModelLoading,
    isAnalyzing,
    isModelReady,
    modelStatus,
    modelProgress,
    windowProgress,
    result,
    error: inferenceError,
    analyzeText,
    preloadModel,
    reset: resetInference,
  } = useAIInference();
  const analysisResult = result
    ? {
        text: result.text,
        category: result.category,
        probs: result.probs,
        aiPercentage: result.aiProbability * 100,
      }
    : null;
  const [route, setRoute] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.hash : ''
  );

  useEffect(() => {
    const onHashChange = () => setRoute(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Surface inference failures. analyzeText never rejects — it stores the
  // failure in the hook's `error` state, so a toast here is the only way the
  // user ever learns the analysis failed.
  useEffect(() => {
    if (inferenceError) {
      setToastMessage('การวิเคราะห์ล้มเหลว กรุณาลองใหม่ / Analysis failed, please try again.');
      setToastVariant('error');
      setIsToastVisible(true);
    }
  }, [inferenceError]);

  // Sync theme with document class
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const handleAnalyze = async () => {
    if (!inputText.trim() || inputText.length < 200 || inputText.length > 10000) return;
    // analyzeText handles its own errors (exposed via the hook's `error`
    // state, surfaced by the toast effect above) — it never rejects.
    await analyzeText(inputText, inferenceMode);
  };

  const handleReportClick = () => {
    if (!result || result.windowCount !== undefined) return;
    setChallenge(''); setVerificationError(false); setFeedbackConsent(false); setChallengeVersion(value => value + 1);
    setExpectedLabel(null);
    setIsModalOpen(true);
  };

  const handleModalClose = () => {
    setIsModalOpen(false);
    setExpectedLabel(null);
  };

  const handleReportSubmit = async () => {
    if (!expectedLabel || !result || result.windowCount !== undefined ||
        isAnalyzing || isModelLoading || submittingRef.current) return;

    if (!config || !challenge || !feedbackConsent) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const payload = secureFeedbackPayload(result, expectedLabel);
      await submitFeedback(config, payload, challenge);

      setToastMessage('Thank you for your feedback!');
      setToastVariant('success');
      setIsToastVisible(true);
      setIsModalOpen(false);
      setExpectedLabel(null);
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Feedback unavailable. Your analysis is unaffected.');
      setToastVariant('error');
      setIsToastVisible(true);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
      setChallenge(''); setChallengeVersion(value => value + 1);
    }
  };

  const handlePrivacyConsent = () => {
    setShowPrivacyModal(false);
    void preloadModel();
  };

  const handleAdminExit = () => {
    window.location.hash = '';
  };

  if (route === '#/admin') {
    return <AdminGateway onExit={handleAdminExit} />;
  }

  const isBusy = isAnalyzing || isModelLoading;

  return (
    <div className="text-on-surface antialiased min-h-screen bg-background font-body transition-colors duration-300">
      {/* TopNavBar */}
      <header className="sticky top-0 w-full z-50 bg-background/70 backdrop-blur-2xl transition-colors duration-300">
        <div className="flex justify-between items-center px-6 py-4 max-w-7xl mx-auto">
          <div className="flex items-center gap-2">
            <span className="text-xl font-bold tracking-tighter text-on-surface font-headline">Transparent Guardian</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={toggleTheme}
              className="p-2 text-on-surface-variant hover:text-primary transition-all rounded-full hover:bg-surface-container-low"
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12 md:py-20 space-y-16">
        {/* Hero Section */}
        <section className="text-center space-y-6 max-w-4xl mx-auto">
          <h1 className="text-5xl md:text-7xl font-extrabold tracking-tighter text-on-surface leading-tight font-headline">
            Forensic Analysis for <br />
            <span className="text-primary">Thai AI Generation</span>
          </h1>
          <p className="text-lg md:text-xl text-on-surface-variant font-medium thai-leading">
            ความโปร่งใสในยุค AI ที่ตรวจสอบได้ด้วยความแม่นยำทางนิติวิทยาศาสตร์ภาษาไทย <br className="hidden md:block" /> 
            ขับเคลื่อนโดยเทคโนโลยี WangchanBERTa เพื่อการวิเคราะห์ที่ปราศจากข้อกังขา
          </p>
        </section>

        {/* Main App Container */}
        <div className="flex flex-col lg:flex-row gap-8 items-start">
          {/* Input Area */}
          <div className={`space-y-6 min-w-0 transition-all duration-700 ease-in-out ${analysisResult ? 'lg:w-[65%]' : 'w-full'}`}>
            {(isModelLoading || (!isModelReady && modelStatus)) && (
              <ModelLoader status={modelStatus} percentage={modelProgress} />
            )}

            {/* The worker reports progress once per completed window. */}
            {isAnalyzing && isModelReady && (
              <ModelLoader
                status={windowProgress
                  ? `วิเคราะห์แล้ว ${windowProgress.completed} จาก ${windowProgress.total} ช่วง / ${windowProgress.completed} of ${windowProgress.total} windows`
                  : 'กำลังวิเคราะห์ข้อความ... / Analyzing text...'}
                percentage={windowProgress ? Math.round(100 * windowProgress.completed / windowProgress.total) : null}
                icon="neurology"
                showElapsed
              />
            )}

            <div className="relative group">
              <div className="bg-surface-container-low rounded-2xl p-8 min-h-[450px] flex flex-col transition-all duration-300 focus-within:bg-surface-container-high">
                {analysisResult ? (
                  <>
                    <textarea
                      className="w-full h-full flex-grow bg-transparent border-none focus:ring-0 text-xl thai-leading text-on-surface placeholder:text-outline-variant resize-none cursor-default select-text"
                      value={inputText}
                      readOnly
                    ></textarea>
                    <div className="flex justify-between items-center mt-8 pt-8">
                      <div className="text-sm font-label tracking-widest uppercase">
                        <span className="text-primary">Analysis complete</span>
                        <p role="status" className="mt-2 normal-case tracking-normal">
                          วิธีวิเคราะห์ / Method: {result?.windowCount === undefined
                            ? 'ตัดให้เหลือส่วนต้น / Truncation (Default)'
                            : 'หน้าต่างเลื่อน / Sliding Window (Experimental)'}
                        </p>
                        {result?.windowCount !== undefined && (
                          <p role="status" className="mt-2 normal-case tracking-normal">
                            วิเคราะห์แล้ว {result.windowCount} ช่วง / {result.windowCount} windows analyzed
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => { resetInference(); setInputText(''); }}
                        className="border border-outline text-on-surface px-10 py-4 rounded-xl font-bold flex items-center gap-2 hover:bg-surface-container-high active:scale-[0.98] transition-all font-label uppercase"
                      >
                        <span>New Analysis</span>
                        <span className="material-symbols-outlined">refresh</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <TextInputBox
                    value={inputText}
                    onChange={setInputText}
                    onAnalyze={handleAnalyze}
                    mode={inferenceMode}
                    onModeChange={setInferenceMode}
                    isAnalyzing={isBusy}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Results Sidebar — animates in after analysis */}
          <div className={`flex-shrink-0 sticky top-28 self-start space-y-6 transition-all duration-[1200ms] ease-in-out overflow-hidden ${analysisResult ? 'lg:w-[33%] opacity-100 max-h-[900px]' : 'w-0 opacity-0 pointer-events-none max-h-0'}`}>
            <DetectionResult
              category={analysisResult?.category ?? 'human'}
              probs={analysisResult?.probs ?? { human: 0, gpt: 0, gemini: 0, other: 0 }}
              aiPercentage={analysisResult?.aiPercentage ?? 0}
              onReportIncorrect={config && result && result.windowCount === undefined ? handleReportClick : undefined}
            />

            <div className="bg-secondary-container/20 rounded-2xl p-6 flex items-center gap-4 transition-colors duration-300">
              <div className="bg-secondary text-white p-3 rounded-full">
                <span className="material-symbols-outlined">verified_user</span>
              </div>
              <div>
                <div className="font-bold text-on-secondary-container text-sm font-headline">Privacy Secured</div>
                <div className="text-xs text-on-secondary-container/70 thai-leading">Detection runs locally. Feedback is sent only with your consent.</div>
              </div>
            </div>
          </div>
        </div>

        {/* Bento Grid Features */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-2 bg-surface-container-low rounded-2xl p-12 overflow-hidden relative min-h-[350px] flex flex-col justify-end group transition-colors duration-300">
            <img 
              className="absolute inset-0 w-full h-full object-cover mix-blend-overlay opacity-20 grayscale group-hover:scale-105 transition-transform duration-700" 
              alt="neural network" 
              src={bgBento}
            />
            <div className="relative z-10 space-y-4">
              <h3 className="text-4xl font-bold tracking-tight font-headline">The Forensic Engine</h3>
              <p className="text-on-surface-variant max-w-lg thai-leading text-lg">
                เราใช้อัลกอริทึมที่ปรับแต่งมาเพื่อภาษาไทยโดยเฉพาะ ตรวจสอบโครงสร้างไวยากรณ์และความถี่ของคำที่ซับซ้อนเกินกว่าระดับภาษาทั่วไปจะทำได้
              </p>
            </div>
          </div>
          <div className="bg-primary text-white rounded-2xl p-12 flex flex-col justify-between transition-colors duration-300">
            <span className="material-symbols-outlined text-6xl">security</span>
            <div className="space-y-4">
              <h3 className="text-3xl font-bold font-headline">Privacy-First Policy</h3>
              <p className="text-on-primary-container/80 text-sm thai-leading">
                ข้อมูลทุกตัวอักษรจะถูกทำลายหลังการวิเคราะห์เสร็จสิ้น ไม่มีการจัดเก็บลงฐานข้อมูลเพื่อฝึกฝนโมเดลซ้ำหากว่าไม่มีการยินยอมจากผู้ใช้ในการส่งข้อความเพื่อปรับปรุงความแม่นยำของโมเดล
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="w-full py-16 bg-surface-container-low mt-20 transition-colors duration-300">
        <div className="flex flex-col md:flex-row justify-between items-center px-10 gap-8 max-w-7xl mx-auto">
          <div className="flex flex-col gap-2">
            <span className="font-black text-on-surface text-xl font-headline">Transparent Guardian</span>
            <p className="text-on-surface-variant text-[10px] tracking-widest uppercase font-label font-bold">
              © 2026 The Transparent Guardian. Powered by WangchanBERTa. Clinical, precise, and indisputable forensic analysis.
            </p>
          </div>
          <a
            href="#/admin"
            className="text-[10px] tracking-widest uppercase font-label font-bold text-on-surface-variant hover:text-primary transition-colors flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">admin_panel_settings</span>
            Admin Review Queue
          </a>
        </div>
      </footer>

      {/* Privacy Consent Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center p-4 bg-on-surface/40 backdrop-blur-xl transition-all duration-300">
          <div className="bg-surface rounded-2xl max-w-xl w-full p-12 space-y-10 shadow-2xl relative overflow-hidden transition-colors duration-300">
            <div className="absolute top-0 left-0 w-2 h-full bg-primary"></div>
            <div className="space-y-6">
              <div className="flex items-center gap-4 text-primary">
                <span className="material-symbols-outlined scale-150">verified</span>
                <h2 className="text-3xl font-bold tracking-tight font-headline">Privacy Consensus</h2>
              </div>
              <p className="text-on-surface-variant thai-leading text-lg">
                ก่อนเริ่มต้นใช้งาน: เราเคารพในความเป็นส่วนตัวของคุณ โดยระบบนี้แบ่งการทำงานออกเป็น 2 โหมด
              </p>
              <ul className="text-on-surface-variant thai-leading text-base space-y-3 mt-4 list-none">
                <li className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-primary mt-0.5 flex-shrink-0">verified_user</span>
                  <span><strong className="text-on-surface">โหมดวิเคราะห์ (Inference):</strong> ข้อความถูกประมวลผลบนอุปกรณ์ของคุณเท่านั้น ไม่มีการส่งข้อมูลออกไปยังเซิร์ฟเวอร์ใดๆ ทั้งสิ้น (Zero-Data Leakage)</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-secondary mt-0.5 flex-shrink-0">volunteer_activism</span>
                  <span><strong className="text-on-surface">โหมดแจ้งผลตอบรับ (Feedback — ไม่บังคับ):</strong> หากคุณเลือกรายงานผลที่ไม่ถูกต้อง ระบบจะขอความยินยอมก่อนส่งข้อความไปยังเซิร์ฟเวอร์แบบไม่ระบุตัวตน เพื่อพัฒนาโมเดลในอนาคต</span>
                </li>
              </ul>
            </div>
            <div className="flex justify-center">
              <button
                onClick={handlePrivacyConsent}
                className="w-full py-5 rounded-xl bg-primary text-white font-bold text-sm hover:opacity-90 transition-all shadow-lg shadow-primary/20 font-label uppercase"
              >
                I UNDERSTAND
              </button>
            </div>
            <div className="text-[10px] text-center text-outline uppercase tracking-widest font-bold font-label">
              LOCAL INFERENCE · OPTIONAL FEEDBACK
            </div>
          </div>
        </div>
      )}

      {/* Report Error Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={handleModalClose}
        title="What should this text be classified as?"
      >
        <div className="p-2 space-y-6">
          {!config && <p role="status">Secure feedback is not configured. Detection remains available.</p>}
          {config && <>
            <label className="block"><input type="checkbox" checked={feedbackConsent} onChange={event => { setFeedbackConsent(event.target.checked); setChallenge(''); setVerificationError(false); }} /> I consent to sending this text, prediction and expected label for administrator review. Verification contacts Cloudflare; do not submit sensitive personal information.</label>
            {feedbackConsent && <FeedbackChallenge key={challengeVersion} siteKey={config.siteKey} onToken={setChallenge} onError={challengeError} />}
            {verificationError && <p role="alert">Verification is unavailable. Please retry later; your analysis is unaffected.</p>}
          </>}
          <p className="text-sm thai-leading text-slate-600 dark:text-slate-300">
            เลือกหมวดที่ถูกต้องเพื่อช่วยปรับปรุงโมเดล (Pick the correct label to help improve the model.)
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setExpectedLabel('Human')}
              disabled={isSubmitting}
              className={`py-5 rounded-xl font-bold text-sm uppercase font-label transition-all ${
                expectedLabel === 'Human'
                  ? 'bg-teal-600 text-white shadow-lg ring-2 ring-teal-400'
                  : 'bg-teal-50 text-teal-900 hover:bg-teal-100 dark:bg-teal-900/30 dark:text-teal-100 dark:hover:bg-teal-900/50'
              }`}
            >
              Human
            </button>
            <button
              type="button"
              onClick={() => setExpectedLabel('AI')}
              disabled={isSubmitting}
              className={`py-5 rounded-xl font-bold text-sm uppercase font-label transition-all ${
                expectedLabel === 'AI'
                  ? 'bg-violet-600 text-white shadow-lg ring-2 ring-violet-400'
                  : 'bg-violet-50 text-violet-900 hover:bg-violet-100 dark:bg-violet-900/30 dark:text-violet-100 dark:hover:bg-violet-900/50'
              }`}
            >
              AI-Generated
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              onClick={handleModalClose}
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-700 dark:text-white dark:hover:bg-slate-600 font-bold text-sm transition-all uppercase font-label"
            >
              Cancel
            </button>
            <button
              onClick={handleReportSubmit}
              disabled={isSubmitting || !expectedLabel || !config || !feedbackConsent || !challenge}
              className="w-full py-3 rounded-xl bg-rose-600 text-white font-bold text-sm hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all uppercase font-label shadow-lg"
            >
              {isSubmitting ? 'Sending...' : 'Submit Report'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Toast */}
      <Toast
        message={toastMessage}
        isVisible={isToastVisible}
        onClose={() => setIsToastVisible(false)}
        variant={toastVariant}
      />
    </div>
  );
}

export default App;
