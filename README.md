# AI-Generated Text Detection and Classification System for Thai-English Code-switching

A CS403 final-year Computer Science project (**68-2_36_pkl-r1**) at Thammasat University. The system fine-tunes WangchanBERTa to classify Thai text as **Human, GPT, Gemini or Other**, and runs the selected ONNX classifier in a browser Web Worker.

The app UI provides two inference modes: **Truncation (Default)** analyzes the first 398 content tokens, and **Sliding Window (Experimental)** analyzes overlapping 398-token windows with a 100-token overlap and averages the per-class Softmax probabilities. Feedback is available for Truncation results.

The finalized **W8A32** model with Truncation achieved **87.3705% test Macro F1** and **97.3624% Human Precision** on the project's original 3,844-example test split. The corpus is **Thai-dominant news**. Supplementary Thai/Latin script-mixing analysis is exploratory; the project does **not** establish a fully annotated linguistic Thai-English code-switching benchmark.

**Current production** [final-project-eta-peach.vercel.app](https://final-project-eta-peach.vercel.app/) serves the latest production build (`dpl_52xXipDSzDRdYJ3VjgTspqHKPB3h`) with the approved W8A32 model. **Truncation (Default)** analyzes the first 398 content tokens. **Sliding Window (Experimental)** analyzes the full text using 398-token windows, 100-token overlap, and mean per-class Softmax. Feedback is available for Truncation results after consent and Cloudflare Turnstile verification. Changes to this repository do not update production until a separate release is approved and deployed.

The supplementary paired evaluation on the same 3,844 examples yielded **86.2825% Macro F1** and **97.6219% Human Precision** for Sliding Window. The results use the original test split. The finalized, signed 64-page submission report ([final_reports/69-1_CS403_68-2_36_pkl-r1.pdf](final_reports/69-1_CS403_68-2_36_pkl-r1.pdf), approved December 17, 2026) retains the original Truncation experiment.

## 1. Academic context and objectives

CS403 extends the earlier CS303/SP1 prototype to four-class source attribution, a balanced news corpus, group-based splitting and browser-side inference. The stated accuracy objectives are test Macro F1 ≥85% and Human Precision ≥95%. Engineering objectives include reproducible tokenization, verified model assets, responsive worker-based inference, optional caching and recovery from initialization/download failures.

These are results for a fixed model and evaluated data distribution, not proof of authorship or a general-purpose forensic detector.

## 2. Features and prediction outputs

- Four-class verdict (`Human Written`, `ChatGPT-Generated`, `Gemini-Generated`, `Other AI-Generated`), four softmax probabilities (`Human / มนุษย์`, `ChatGPT`, `Gemini`, `Other AI / AI อื่นๆ`), and combined AI score `1 − P(Human)`.
- Bilingual (Thai/English) text entry (`200–10,000` characters), character counter, model loading progress bar, sliding-window progress bar (`วิเคราะห์แล้ว X จาก Y ช่วง / X of Y windows`), error toasts, retry, and **Light / Dark theme toggle** (top-right Sun/Moon button; there is no separate TH/EN language switcher in the UI).
- The mode selector defaults to **Truncation**, which analyzes the first 398 content tokens. **Sliding Window (Experimental)** is selectable and analyzes the full text in 398-content-token windows with a 100-token overlap, averaging per-class Softmax probabilities. A one-window Sliding Window result is equivalent to Truncation. Feedback is offered only for Truncation results.
- Dedicated Web Worker, SHA256-pinned model/tokenizer assets, optional Cache API persistence, and serialized inference requests.
- Production feedback uses explicit consent, Cloudflare Turnstile, and a server-only validated Edge gateway (`Report Incorrect Result`). Admin (`#/admin` via footer `Admin Review Queue`) uses Supabase Auth plus a database-protected allowlist/session check. Inference works independently without any `.env` configuration; when backend env vars are omitted or invalid, the Feedback button is hidden and inference stays fully operational.

| ID | Label | Meaning in this dataset |
|---:|---|---|
| 0 | Human | Text collected from the designated human news sources |
| 1 | GPT | `gpt-4o-mini` generations |
| 2 | Gemini | `gemini-2.5-flash-lite` generations |
| 3 | Other | Included DeepSeek/Qwen generations: `deepseek/deepseek-chat` and `qwen/qwen-2.5-7b-instruct` |

**Other is a trained class, not an unknown-model detector.** Softmax scores are not calibrated confidence guarantees. Never use a verdict alone to accuse a writer of misconduct.

## 3. Technology stack

| Component | Implementation |
|---|---|
| Frontend | React 19, TypeScript 6, Vite 8, Tailwind CSS 4 |
| Browser inference | `onnxruntime-web` **1.26.0-dev.20260416-b7804b056c**, WASM, one thread |
| Browser tokenizer | `@huggingface/tokenizers` **0.1.3**, saved-map normalizer adapter |
| Research | Python, PyTorch, Transformers, scikit-learn, ONNX/ONNX Runtime |
| Production backend | Supabase Auth, administrator allowlist/RLS, validated Edge ingestion and Turnstile; live RLS/Auth, real CAPTCHA feedback, administrator moderation and native concurrent limiting verified |
| Verification | Node test runner, TypeScript, ESLint, archived desktop-browser smoke tests |

The application lockfile resolves dependency versions. The exact tokenizer/runtime pins are part of the compatibility contract; upgrading them requires renewed parity and browser validation.

## 4. Architecture and browser inference

```mermaid
flowchart LR
    UI[React text input] --> Hook[Inference hook and service]
    Manifest[Pinned asset manifest] --> Assets[Download/cache and SHA256 checks]
    Assets --> Worker[Dedicated Web Worker]
    Hook --> Worker
    Worker --> Tokenizer[Saved-map tokenizer: 400 tokens]
    Tokenizer --> ONNX[ONNX Runtime Web WASM: W8A32]
    ONNX --> Result[Four logits: softmax and argmax]
    Result --> UI
```

The service verifies asset lengths/hashes, transfers buffers to the worker and checks worker artifact/runtime identity. The worker checks model configuration and tensor schemas. Requests are serialized; failed sessions are terminated and can be recreated. Caching is optional and cached bytes are verified before use.

The UI selects between two inference methods. **Truncation (Default)** tokenizes the input and keeps the first **398 content tokens**. **Sliding Window (Experimental)** uses `tokenizer.windows()` to cover the full token sequence with windows of up to **398 content tokens** and **100-token overlap** (`stride = 298`), then `combineWindowResults()` averages per-class Softmax probabilities. Both methods use `input_ids` and `attention_mask`, INT64 `[1,400]`, with BOS=5, EOS=6, PAD=1 and right padding; output is FP32 `logits` `[1,4]`. Feedback is available only for Truncation results. The tokenizer is SentencePiece-style **Unigram/Metaspace with the saved normalization mapping**, not an interchangeable NFKC approximation.

## 5. Dataset and splitting

| Split | Records | Source-article groups | Records per class |
|---|---:|---:|---:|
| Training | 30,740 | 7,685 | 7,685 |
| Validation | 3,844 | 961 | 961 |
| Test | 3,844 | 961 | 961 |
| Total | **38,428** | **9,607** | **9,607** |

Human news came from Sanook and The Standard. Source articles were expanded into human and three AI-class records using polish/pure generation modes; only complete four-class groups surviving cleaning were retained. Splitting shuffles source article IDs with a fixed seed and assigns whole groups approximately 80/10/10, following the group-separation principle rather than row-level random splitting.

Group separation does not exclude semantic near-duplicates, pretraining contamination or source/length/generator/mode confounding. Human labels describe source provenance, not independently verified absence of AI assistance. Corpus redistribution and source permissions require separate review; raw datasets are kept local.

## 6. Training and W8A32 optimization

The base model is `airesearch/wangchanberta-base-att-spm-uncased`, fine-tuned with a four-class classification head. Recorded training settings include maximum length 400, learning rate `1e-5`, batch size 8 with two gradient-accumulation steps, four configured epochs and early stopping. The best checkpoint was `checkpoint-5766` at epoch 3.

The selected artifact uses symmetric INT8 storage for selected linear weights per output channel and word/position embeddings per row, with FP32 scales. Foldable Cast/Mul reconstructs FP32 weights; activations and model computation remain FP32. Token-type embeddings, biases, normalization and other unselected constants remain FP32. This is **weight-only W8A32**, not all-INT8 execution.

| Model property | Approved value |
|---|---|
| Artifact | `wo_pc_foldable.onnx` |
| Size | **106,299,948 bytes** (106.30 decimal MB) |
| SHA256 | `4baa5cb331f6cad7d90492d33c3e9a5bf53a45029ca5a563aaa86f7a46bc84a2` |
| Storage reduction versus FP32 | Approximately **74.76%** |

The size reduction does not imply the same RAM or latency reduction. Quantization configuration was selected using validation data. `scripts/export_onnx.py` is the **historical per-tensor dynamic INT8 exporter**, not the producer of this approved W8A32 artifact; it also replaces output directories. Do not run it as a setup step or overwrite preserved model evidence.

## 7. Verified evaluation results

| Model / split | Macro F1 |
|---|---:|
| Original FP32 / original test | 87.5074% |
| Controlled FP32 / validation | 88.7861% |
| Selected W8A32 / validation | **88.8342%** |
| Fixed W8A32 / original test | **87.3705%** |

| Final W8A32 test metric | Result |
|---|---:|
| Accuracy | 87.3569% |
| Macro Precision | 88.8430% |
| Macro Recall | 87.3569% |
| Macro F1 | 87.3705% |
| Human Precision | 97.3624% |
| Human Recall | 88.3455% |
| Human F1 | 92.6350% |

The model exceeds the Macro F1 target by 2.3705 percentage points. Its Macro F1 is 0.1369 percentage points below FP32; 20 of 3,844 class predictions differ. This is not a statistical-equivalence claim. **112/961 human texts were classified as AI**: high Human Precision does not mean zero false accusations.

The original test split had been inspected during earlier diagnostics. The final pass used the fixed, validation-selected model, but was not a never-inspected blind test. No claim extends automatically to essays, social media, unseen generators or other domains. Hosted browser smoke tests established 36 functional inferences across Edge, Chrome and Firefox; they are separate from corpus accuracy evaluation. `scripts/last_metrics.json` is an older **binary** evaluation and must not be quoted as the final four-class result.

## 8. Repository structure

Main directories and files visible in this working tree (generated/ignored artifacts are omitted):

```text
CS403-final-submission/
├── final_reports/
│   ├── 69-1_CS403_68-2_36_pkl-r1.pdf
│   ├── 69-1_CS403_68-2_36_pkl-r1_abstract_th.txt
│   └── 69-1_CS403_68-2_36_pkl-r1_abstract_en.txt
├── demo/                            MISSING: add the required link file after a Drive URL is provided
├── ai-detection-app/                React + TypeScript + Vite frontend (authoritative npm project)
│   ├── model-assets/                Tracked tokenizer.json, tokenizer_config.json, config.json, runtime-hashes.json
│   ├── public/                      favicon.svg, icons.svg (generated artifacts/ and legacy model/ are git-ignored)
│   ├── scripts/                     prepare-model.mjs (local asset verification/provisioning)
│   ├── security/                    README.md (security operations and verification guide)
│   ├── src/
│   │   ├── assets/                  bg_bento.png
│   │   ├── components/              admin/ (AdminGateway, AdminDashboard), common/ (Modal, ModelLoader, Toast, FeedbackChallenge), detection/ (TextInputBox, DetectionResult)
│   │   ├── hooks/                   useAIInference.ts
│   │   ├── inference/               artifacts.ts, client.ts, contract.ts, feedback.ts, manifest.ts, model-manifest.json, tokenizer.ts
│   │   ├── lib/                     supabaseClient.ts
│   │   ├── security/                adminAuthorization.ts, feedbackTransport.ts
│   │   ├── services/                inferenceService.ts
│   │   └── workers/                 inferenceWorker.ts
│   ├── tests/                       client.test.ts, reliability.test.ts, security.test.ts, tokenizer-parity.test.ts
│   ├── .gitignore
│   ├── DESIGN.md
│   ├── MODEL_UPDATE.md
│   ├── README.md
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json                 Authoritative app manifest & npm scripts
│   ├── package-lock.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.app.json / tsconfig.json / tsconfig.node.json
│   ├── vercel.json
│   └── vite.config.ts
├── scripts/                         Python dataset/training/evaluation pipeline & legacy/ archive
│   ├── build_dataset_v3.py / build_gen_source.py / gen_prompts.py
│   ├── sanook_scraper.py / thestandard_scraper.py / requirements.txt
│   ├── generate_gemini.py / generate_openai_realtime.py / generate_openrouter.py
│   ├── train_model.py / evaluate_model.py / confusion_matrix.py / export_onnx.py / upload_to_hf.py
│   ├── last_metrics.json            Historical binary baseline metrics (not final 4-class results)
│   └── legacy/                      Archived earlier pipeline scripts
├── supabase/                        Edge Function (submit-feedback/), SQL migrations (harden_reports, sliding_window_feedback_method), security tests & config.toml
├── .github/workflows/               keep-alive.yml (retired in this branch)
├── .gitignore
├── package-lock.json                Empty root placeholder only (no root package.json)
├── vercel.json                      Root Vite config (Vercel project root is ai-detection-app/)
└── README.md
```

The required PDF and both abstracts are present in `final_reports/`. The `demo/` directory and required demo-link file are not present in this working tree; the tree marks this explicitly rather than claiming the deliverable exists. The npm project and authoritative lockfile are inside `ai-detection-app/`; run application commands from that directory.

## 9. Prerequisites and installation

Required software to run the web application locally:

- **Git** (to clone the repository)
- **Node.js >= 24.0.0** (the `engines` requirement in `ai-detection-app/package.json`; also required by the configured Node test runner)
- **npm** (bundled with Node.js; use the version shipped with the installed Node.js)
- **Modern desktop browser** with WebAssembly (WASM/SIMD), Web Workers, and Web Crypto API (`localhost` or HTTPS)
- **Python 3** *(optional)* — **not required** for the web application or browser inference; only needed for offline dataset scraping/training scripts in `scripts/` (`scripts/requirements.txt` covers `requests` and `beautifulsoup4` for scrapers only)

Clone the group's CS403 submission repository, then install the locked application dependencies:

```powershell
git clone https://github.com/ComSciThammasatU-CSAR/2569-1-cs403-final-submission-68-2_36_pkl-r1.git
cd 2569-1-cs403-final-submission-68-2_36_pkl-r1
cd ai-detection-app
node --version
npm --version
npm install
```

For a clean, lockfile-exact installation, `npm ci` may be used instead of `npm install`.

**Fresh-clone model requirement:** Large binary artifacts (`wo_pc_foldable.onnx`, `106,299,948` bytes, SHA256 `4baa5cb331f6cad7d90492d33c3e9a5bf53a45029ca5a563aaa86f7a46bc84a2`) and validation datasets are excluded from Git (`.gitignore`). On a fresh clone, `npm run dev` / `npm run build` will stop at `scripts/prepare-model.mjs` until you supply the approved `wo_pc_foldable.onnx` artifact locally via `W8A32_MODEL_SOURCE` (see Section 10).

## 10. Environment configuration

**No `.env` file or backend credentials are required for AI text detection.** Client-side ONNX Runtime Web inference runs completely offline from local static assets once provisioned. Note that there is currently **no `.env.example` template committed** in the repository; `src/lib/supabaseClient.ts` only enables Secure Feedback and Admin (`#/admin`) when all four `VITE_*` variables below are valid. If unset, empty, or set to placeholder strings, `backendConfig()` returns `null` safely — hiding the `Report Incorrect Result` button while keeping detection fully functional without crashing.

| Variable | Scope / purpose |
|---|---|
| `W8A32_MODEL_SOURCE` | Node build/preparation process (`prepare-model.mjs`): local path to the approved `wo_pc_foldable.onnx` file |
| `VITE_BACKEND_MODE` | Set to `secure-v1` to enable Supabase Feedback & Admin |
| `VITE_SUPABASE_URL` | Supabase HTTPS API origin (`https://<project-ref>.supabase.co`, no trailing path/query); browser-visible |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key (`sb_publishable_...` or valid `anon` JWT); `sb_secret_` and `service_role` keys are rejected |
| `VITE_TURNSTILE_SITE_KEY` | Public Cloudflare Turnstile site key for the feedback widget |
| `VITE_R2_MODEL_URL` | Legacy setting; ignored by the manifest-based inference pipeline |

To provision the approved W8A32 model (required before `npm run dev` / `npm run build` on a fresh clone):

```powershell
# PowerShell (inside ai-detection-app/)
$env:W8A32_MODEL_SOURCE = 'C:\approved-artifacts\wo_pc_foldable.onnx'
npm run prepare:model
```

Alternatively, pass the path positionally: `node scripts/prepare-model.mjs 'C:\approved-artifacts\wo_pc_foldable.onnx'`. Once verified under `public/artifacts/thai-en-w8a32-4baa5cb331f6-v1/`, `prepare-model.mjs` verifies its SHA256 and copies missing tokenizer/runtime assets automatically without overwriting existing verified files.

For optional local secure-backend testing (Feedback + Admin), create an ignored `ai-detection-app/.env` file with public values only (note that `ai-detection-app/.env` is ignored by root `.gitignore`):

```dotenv
VITE_BACKEND_MODE=secure-v1
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY
VITE_TURNSTILE_SITE_KEY=YOUR_PUBLIC_SITE_KEY
```

Replace placeholders only with public values supplied for the authorized local environment. Do not commit `.env`. Never put a Supabase `sb_secret_` / `service_role` key, Cloudflare Turnstile secret, provider API key, password or access token in a `VITE_*` variable; Vite embeds those variables in browser code. Legacy `VITE_SUPABASE_ANON_KEY` and `VITE_ADMIN_PASSCODE` are not read by the current client.

## 11. Development server

From `ai-detection-app/`:

```powershell
npm run dev
```

If `npm run dev` encounters a Vite error loading `ort-wasm-simd-threaded.jsep.mjs` from `/public`, use the production preview build instead:

```bash
npm run build
npm run preview
```

This executes `node scripts/prepare-model.mjs && vite` (verifying model/tokenizer/runtime hashes in `public/artifacts/thai-en-w8a32-4baa5cb331f6-v1/` before starting the Vite dev server, typically at `http://localhost:5173`). `localhost` or HTTPS is required for Web Crypto SHA256 verification and Web Workers. The UI accepts `200–10,000` characters. Truncation is selected by default; select Sliding Window to analyze long text across overlapping windows. Feedback is available for Truncation results only.

### คู่มือใช้งานโดยย่อ (ภาษาไทย)

1. ติดตั้ง Git, Node.js 24 ขึ้นไป และเบราว์เซอร์รุ่นปัจจุบัน จากนั้น clone repository ตามคำสั่งข้างต้น
2. เข้า `ai-detection-app/` แล้วติดตั้ง dependencies ด้วย `npm ci`
3. ใน clone ใหม่ ต้องได้รับไฟล์โมเดล `wo_pc_foldable.onnx` จากแหล่งที่ได้รับอนุญาตก่อน ตั้งค่า `W8A32_MODEL_SOURCE` เป็น path ของไฟล์ แล้วรัน `npm run prepare:model` ตามตัวอย่างในหัวข้อ Environment configuration
4. ถ้าต้องการทดสอบ Feedback ในเครื่อง ให้สร้าง `ai-detection-app/.env` และกำหนดเฉพาะค่าฝั่ง public ที่ได้รับอนุญาตตามตาราง Environment configuration; ไม่ต้องตั้งค่าเหล่านี้เพื่อใช้ระบบวิเคราะห์ และห้ามใส่ secret
5. รัน `npm run dev` แล้วเปิด URL ที่ Vite แสดง (ปกติ `http://localhost:5173`)
6. ที่ [Production URL](https://final-project-eta-peach.vercel.app/) วางข้อความยาว 200–10,000 ตัวอักษรแล้วกด Analyze. **Truncation (Default)** วิเคราะห์ 398 content tokens แรก; เลือก **Sliding Window (Experimental)** เพื่อวิเคราะห์ข้อความยาวทั้งหมดด้วยหน้าต่าง 398 tokens ที่ซ้อนทับกัน 100 tokens และเฉลี่ย Softmax. ปุ่ม Report Incorrect Result ใช้กับผล Truncation โดยต้องให้ความยินยอม (consent) และผ่าน Cloudflare Turnstile
7. ส่งรายงานฉบับสุดท้ายและบทคัดย่อจาก `final_reports/`. ลิงก์วิดีโอสาธิตต้องอยู่ใน `demo/69-1_CS403_68-2_36_pkl-r1_demo_link.txt`

## 12. Build and tests

Run from `ai-detection-app/`:

```powershell
npm test           # node --experimental-strip-types --test tests/*.test.ts
npm run lint       # eslint .
npm run build      # node scripts/prepare-model.mjs && tsc -b && vite build
npm run preview    # vite preview (serves dist/ locally)
```

`npm test` runs 30 tests across `tests/client.test.ts`, `tests/reliability.test.ts`, `tests/security.test.ts`, and `tests/tokenizer-parity.test.ts` (including all **3,844 frozen validation examples plus 15 edge cases** and Sliding Window boundary tests). Because large validation datasets and private parity fixtures are excluded from Git, corpus-dependent checks in `tokenizer-parity.test.ts` require supplying those local data fixtures separately, while `client.test.ts`, `reliability.test.ts`, and `security.test.ts` run directly on a fresh clone.

## 13. Model hosting and assets

For replacing the classifier with a new model version, follow the [model replacement runbook (Thai)](ai-detection-app/MODEL_UPDATE.md). It includes PowerShell SHA256/size checks, manifest and runtime path changes, validation and feedback compatibility gates, new release packaging, staged Vercel commands, promotion and rollback. `prepare:model` provisions the manifest-pinned artifact; it does not approve or deploy a different model. The current manual release contract and compressed payload reproduce the existing production version and must not be reused as if they contained a new model.

The [source manifest](ai-detection-app/src/inference/model-manifest.json) binds model identity, tokenizer/configuration hashes, four labels and runtime version. [Asset preparation](ai-detection-app/scripts/prepare-model.mjs) validates rather than silently overwriting existing files. Generated assets live under:

```text
ai-detection-app/public/artifacts/thai-en-w8a32-4baa5cb331f6-v1/
```

They include the model, tokenizer, tokenizer/model configuration, manifest and matched `.mjs`/`.wasm` runtime assets. Only this selected public asset set is packaged; the old `public/model/` is not selected. The versioned URLs are same-origin and root-relative. Do not substitute the old R2 model, mutable tokenizer URL or mismatched runtime. Subdirectory/cross-origin hosting needs explicit path/header review and tests.

## 14. Deployment overview

Canonical production: **https://final-project-eta-peach.vercel.app/**. Deployment `dpl_52xXipDSzDRdYJ3VjgTspqHKPB3h` was staged with `--prod --skip-domain`, accepted before promotion, and subsequently promoted by the owner. All three production aliases point to it:

- `final-project-eta-peach.vercel.app` (canonical public entry point).
- `final-project-chitipat92547-7679s-projects.vercel.app`.
- `final-project-git-deploy-chitipat92547-7679s-projects.vercel.app`.

The previous deployment `dpl_GnJvRAogUL4XoUjewLy7A4GNZBWU` remains retained for rollback. Its legacy anonymous backend cannot bypass the hardened database; a frontend rollback must never restore unsafe grants or a client passcode.

The production package contains **18 served assets**. A reviewed **23-file / 99,015,449-byte** Brotli source wrapper reconstructs the exact tested bytes without dependency installation, app recompilation or environment expansion. Model, tokenizer, worker and WASM are served from the same HTTPS origin. The original R2 object was not replaced. The earlier 16-file inference-only staging output is an archived predecessor, not this security-integrated production build.

The Vercel project is `final-project`, Root Directory `ai-detection-app`, Production Branch **deploy**, with Ignored Build Step **Only build production**. Root `vercel.json` alone is not the full verified production release configuration: the frozen wrapper also provides reviewed CSP, MIME and cache policies. Live origins and Turnstile hostname coverage must be configured explicitly per hostname; canonical production feedback preflight is verified. Other aliases do not automatically gain CAPTCHA/CORS coverage merely by pointing at the same app.

As of 13 November 2026, deploy is synchronized to reviewed source at defeed3e8b2c59732a3c6ca8d9fb1edceee7794b. That branch disables automatic Git deployments in both Vercel configuration files and uses a fail-closed app ignored-build command. Releases are manual and staged before any separate promotion approval. See the [pinned deploy release guide](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/README.md). These guards apply to branches containing that configuration; do not infer that an unrelated docs branch has the same guard. The original production wrapper described above is unchanged; the newer manual-source wrapper has different metadata and 99,016,728 bytes but reconstructs the same 18 assets.

GitHub source and deployed artifacts have separate release histories. The `deploy` branch has unrelated history; never merge main into it automatically. Review source on a non-production branch, integrate through the repository review process, provision the approved ignored assets and validate a separate release before an explicitly authorized traffic switch. A non-production Git push may create an ignored/canceled Vercel record; verify current settings rather than assuming every push is inert. This main-branch mode-selector update does not deploy a new application; production remains deployment `dpl_52xXipDSzDRdYJ3VjgTspqHKPB3h` until a separate release is approved and deployed.

## 15. Privacy and security

Inference processes text inside the worker. With secure backend mode enabled, feedback sends text/prediction only after explicit consent and Turnstile verification. Anonymous direct table access is denied; administrators require Auth and an owner-managed database allowlist plus a current session. Only report status can be updated. The obsolete browser passcode and localStorage cooldown are not used for authorization or abuse control.

Feedback follows a separate security boundary:

```mermaid
flowchart LR
    User[Explicit feedback consent] --> Widget[Turnstile challenge]
    Widget --> Edge[submit-feedback Edge Function]
    Edge --> Verify[Cloudflare Siteverify: host and action]
    Verify --> RPC[Service-only validated ingestion RPC]
    RPC --> Limits[Atomic global rate limits and replay receipts]
    Limits --> Reports[Reports protected by forced RLS]
    Admin[Administrator login] --> Auth[Supabase Auth]
    Auth --> Allowlist[Owner-managed allowlist and active session]
    Allowlist --> Reports
```

Direct anonymous table INSERT/SELECT/UPDATE/DELETE/TRUNCATE is denied. The public Edge endpoint deliberately uses verify_jwt=false so an anonymous visitor can submit **only after real CAPTCHA and strict server validation**; service credentials remain server-only. New reports are pending. Model ID, text bounds, normalized four-class probabilities, argmax/AI percentage and user label are checked. Private challenge hashes and atomic database caps enforce replay protection and global limits of **10 accepted submissions/minute and 100/hour**. These caps survive browser resets; they are not a localStorage cooldown or a complete traffic/WAF defense.

Real administrator login, allowlist revocation, approval/rejection, normal-browser CAPTCHA submission, anonymous REST denial and native overlapping database transactions were exercised. The accepted production build passed three-browser inference/recovery and all 18 served hashes. Staged moderation was independently observed in database state; later production feedback acceptance is documented by the owner/server-log confirmation. Current read-only verification confirms the public build and canonical 204 feedback preflight without submitting/deleting reports.

The older inference-only copy disabled feedback/admin and remains a separate baseline. The current tests retain limitations: natural JWT expiry and targeted valid-but-expired/wrong-action/wrong-host CAPTCHA cases were not all forced end-to-end. Global limits can be exhausted by abuse, sessions are memory-only, and provider logs may retain request metadata. Feedback is untrusted user opinion, not independently verified authorship or automatic training data. Retain operational test records when the owner requests it; do not delete them as routine cleanup. Do not submit sensitive personal information.

Never commit `.env` files, real API keys, private browser profiles, authentication tokens, raw feedback, training checkpoints or unreviewed scraped data. An ignored file can still be tracked from an earlier commit; review history as well as `.gitignore`.

## 16. Academic deliverables and reproducibility

| Deliverable | File | Description |
|---|---|---|
| Approved final report | [final_reports/69-1_CS403_68-2_36_pkl-r1.pdf](final_reports/69-1_CS403_68-2_36_pkl-r1.pdf) | Signed final report (64 pages, approved December 17, 2026) |
| Thai abstract | [final_reports/69-1_CS403_68-2_36_pkl-r1_abstract_th.txt](final_reports/69-1_CS403_68-2_36_pkl-r1_abstract_th.txt) | Thai abstract (UTF-8) |
| English abstract | [final_reports/69-1_CS403_68-2_36_pkl-r1_abstract_en.txt](final_reports/69-1_CS403_68-2_36_pkl-r1_abstract_en.txt) | English abstract (UTF-8) |
| Demo video link | `demo/69-1_CS403_68-2_36_pkl-r1_demo_link.txt` | Missing from this working tree; add after the owner supplies the viewable Google Drive link |

Do not substitute historical draft reports or binary metrics (`scripts/last_metrics.json`). Full dataset/model training reproduction requires supplying local dataset splits and the approved `wo_pc_foldable.onnx` artifact (`W8A32_MODEL_SOURCE`) separately from the Git repository, using a dedicated output directory so preserved evaluation records are not overwritten. `scripts/requirements.txt` contains scraper requirements only, not the complete training/evaluation environment.

## 17. Generative AI usage disclosure

Generative models produced the labeled AI training examples through the recorded data pipeline. AI assistants also supported programming/debugging, diagnostics, documentation and report preparation. Numerical claims here come from saved experimental evidence, not generated estimates. The author remains responsible for code, provenance, references, diagram accuracy and interpretation; the fuller disclosure is in Appendix ก of the finalized, signed 64-page report ([final_reports/69-1_CS403_68-2_36_pkl-r1.pdf](final_reports/69-1_CS403_68-2_36_pkl-r1.pdf), approved December 17, 2026).

## 18. Known limitations

- Evaluated news-domain distribution and operational authorship labels; no general cross-domain or unseen-generator guarantee.
- Prior diagnostic test inspection; no claim of an untouched blind test or complete contamination exclusion.
- Exploratory script proxies without bilingual language-span annotation; subgroup confounding and small high-mixing groups.
- Human false-AI errors, uncalibrated probabilities and class-specific performance differences.
- Substantial browser memory/first-load costs; single-thread WASM and a development-tagged pinned runtime.
- Desktop Edge/Chrome/Firefox evidence does not establish mobile, Safari, offline or low-memory support.
- Secure staged moderation was independently verified and production feedback was exercised; targeted CAPTCHA expiry/action and natural JWT-expiry tests remain limitations; ordinary-build/frozen-staging differences and private artifacts are needed for complete reproduction.

## 19. Future work

Backend Auth/RLS, validated CAPTCHA ingestion and atomic server-side rate limits are implemented. Further priorities are administrator MFA, trusted-gateway abuse controls and retention/monitoring, an independently collected untouched evaluation set, verified authorship provenance, bilingual annotation, open-set detection, robustness/cross-domain testing and separately validated runtime/device optimization. These additional items are proposals, not completed results.

## 20. Academic attribution and submission

Author: **Chitipat Jampa**. Final-year Computer Science project (**68-2_36_pkl-r1**), Faculty of Science and Technology, **Thammasat University**, CS403/SP2. The finalized 64-page report ([final_reports/69-1_CS403_68-2_36_pkl-r1.pdf](final_reports/69-1_CS403_68-2_36_pkl-r1.pdf)) is signed and approved as of December 17, 2026.

Submission repository: [ComSciThammasatU-CSAR/2569-1-cs403-final-submission-68-2_36_pkl-r1](https://github.com/ComSciThammasatU-CSAR/2569-1-cs403-final-submission-68-2_36_pkl-r1). Upstream project source: [chitipatJampa0947/FinalProject](https://github.com/chitipatJampa0947/FinalProject). No repository-wide license file is currently supplied; do not infer redistribution rights for news text, model artifacts, templates or third-party materials. Submission should use selective reviewed commits and an explicitly approved push; preserve private research evidence separately.

## Released website and repository source

The production website uses the latest production build with Truncation as the default and Sliding Window as an experimental option. Feedback is available for Truncation results. Publishing source changes does not promote or replace the production deployment; see Section 14 for the current release process and deployment record.

On the same 3,844-example Thai news test split, W8A32 with Truncation scored 87.3705% Macro F1 and 97.3624% Human Precision. The supplementary Sliding Window evaluation scored 86.2825% and 97.6219%, respectively. The study reused the original test set and did not establish performance on an independent test set or a linguistic code-switching benchmark.

The finalized, signed 64-page report (approved December 17, 2026) is available at [final_reports/69-1_CS403_68-2_36_pkl-r1.pdf](final_reports/69-1_CS403_68-2_36_pkl-r1.pdf).
