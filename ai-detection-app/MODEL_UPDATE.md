# คู่มือเปลี่ยนโมเดลและเผยแพร่ผ่าน Vercel

## 1. Quick Guide

ใช้ส่วนนี้อธิบายภาพรวมใน **3–5 นาที** เปิดไฟล์ให้ดูและใช้คำสั่งอ่าน SHA256 ได้ทันที ถ้าจะเปิดเว็บให้ใช้ local build ที่เตรียมและทดสอบไว้แล้ว ส่วนคำสั่ง deploy, promote, rollback และการแก้ backend ใช้แสดงขั้นตอนเท่านั้นระหว่างสอบ

### ขั้นที่ 1 เตรียมโมเดลใหม่ · Read-only

เลือกไฟล์ ONNX ที่มีผลประเมินและหลักฐานอนุมัติ เก็บเป็นไฟล์รุ่นใหม่และเก็บรุ่นเดิมไว้ เทียบอินพุต `input_ids` กับ `attention_mask` แบบ INT64 ขนาด `[1,400]`, เอาต์พุต `logits` แบบ FP32 ขนาด `[1,4]`, tokenizer และลำดับ Human → GPT → Gemini → Other ตัวโมเดลต้องรันได้จริงกับ WASM ที่เลือกใช้

### ขั้นที่ 2 ตรวจ SHA256 และขนาด · Read-only

```powershell
$model = 'C:\approved-artifacts\model-v2.onnx'
(Get-FileHash -LiteralPath $model -Algorithm SHA256).Hash
(Get-Item -LiteralPath $model).Length
```

สองบรรทัดนี้เหมาะสำหรับสาธิต ค่า SHA256 ใช้ยืนยันว่าเป็นไฟล์ที่อนุมัติ ให้เทียบกับแฮชและจำนวนไบต์ที่บันทึกไว้ในหลักฐานอนุมัติของรุ่นใหม่

### ขั้นที่ 3 แก้ Configuration · Local changes

แก้ใน Release Working Copy ที่แยกและตรวจแล้ว ตัวอย่างด้านล่างใช้ชื่อรุ่น `thai-en-w8a32-<hash-prefix>-v2` โดยต้องแทนค่าระหว่าง `< >` ด้วยค่าจริงก่อนใช้งาน

| ไฟล์ | ค่าเดิม → ค่าใหม่ | เหตุผล |
| --- | --- | --- |
| [model-manifest.json](src/inference/model-manifest.json) | ID `thai-en-w8a32-4baa5cb331f6-v1` → `thai-en-w8a32-<hash-prefix>-v2`; SHA256 `4baa…84a2` → `<approved-sha256>`; bytes `106299948` → `<approved-bytes>` | ผูกตัวตนและขนาดกับไฟล์ ONNX รุ่นใหม่ |
| [runtime-hashes.json](model-assets/runtime-hashes.json) และ manifest | URL จาก `/artifacts/<old-id>/…` → `/artifacts/<new-id>/…` ทั้งโมเดล, tokenizer, config และ runtime | ให้เว็บและ Cache API แยกเวอร์ชัน |
| [model-assets](model-assets/README.md) และ manifest | คง tokenizer/config ได้ถ้า bytes เดิมและคู่กับโมเดลใหม่ ถ้าไฟล์เปลี่ยนให้ทบทวน contract และแก้ hashes/bytes รวมถึง `model.tokenizerSha256` | ทำให้ browser ใช้ tokenizer ที่ตรงกับรุ่น |
| [Edge handler](../supabase/functions/submit-feedback/handler.ts) และ [SQL ingestion](../supabase/migrations/20261112134950_harden_reports.sql) | การตรวจ `model_id` รุ่นเดิม → รายการรุ่นเก่าและรุ่นใหม่ที่ผ่านการอนุมัติ | ให้ Feedback ใช้ได้ทั้งตอนเปลี่ยนรุ่นและ rollback การนำขึ้น backend เป็น External changes ที่ต้องอนุมัติแยก |

### ขั้นที่ 4 เตรียมโมเดลและ Build · Local testing

จาก `ai-detection-app` ใน Working Copy ที่ติดตั้ง dependencies จาก lockfile แล้ว และใช้ `$Node` / `$NpmCli` ของ release ตาม Detailed Guide

```powershell
$env:W8A32_MODEL_SOURCE = $model
& $Node $NpmCli run prepare:model
& $Node $NpmCli test
& $Node $NpmCli run build
```

`prepare:model` ตรวจขนาด/แฮชและเตรียม assets, `test` รัน regression และ `build` ตรวจ TypeScript แล้วสร้าง `dist` ด้วย Vite สำหรับใช้งานจริงใช้คำสั่งพร้อมตัวตรวจข้อผิดพลาดใน Detailed Guide

### ขั้นที่ 5 ทดสอบบนเครื่อง · Local testing

```powershell
& $Node $NpmCli run preview
```

เปิด URL local ที่ Terminal แสดง ตรวจ progress โหลดโมเดล, WASM, คำทำนายสี่คลาส, cache และการโหลดใหม่เมื่อมีปัญหา ใช้ผล Validation ของโมเดลใหม่ประเมินคุณภาพ ส่วน local preview ใช้ตรวจการทำงานของเว็บ หยุดด้วย Ctrl+C

### ขั้นที่ 6 สร้าง Upload Package · Local changes / Local testing

สร้างแพ็กเกจใหม่จาก `dist` ที่ผ่านตรวจ พร้อม inventory, compressed payload และหลักฐานว่าคืนไฟล์ได้ครบทุก SHA256 **หยุดตรงนี้ถ้ายังไม่มี Release Builder หรือกระบวนการสร้างและคืนไฟล์ของรุ่นใหม่ที่ผ่าน review** [manual-release.mjs](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/scripts/manual-release.mjs) ล็อกโมเดลเดิมและ Production Inventory เดิมทั้ง 18 assets แพ็กเกจเดิมจึงใช้เผยแพร่ได้เฉพาะไฟล์เดิม

### ขั้นที่ 7 สร้าง Staged Production · External changes

แสดงคำสั่งนี้ให้กรรมการดูได้ ส่วนการรันจริงต้องมีแพ็กเกจใหม่ที่ผ่านตรวจและได้อนุมัติแล้ว

```powershell
& $Node $VercelCli deploy --prod --skip-domain --project $Project --scope $Team --cwd $UploadParent
```

`--prod` เลือก Production environment และ `--skip-domain` ระงับการผูก production domains อัตโนมัติ รันจาก `upload-parent` ที่มีโฟลเดอร์ย่อย `ai-detection-app/` ตรงกับ Root Directory ตรวจ aliases เดิมอีกครั้งหลังรัน [Vercel Staged Production](https://vercel.com/docs/cli/deploy#skip-domain)

### ขั้นที่ 8 ทดสอบ Promote และ Rollback · Read-only / Production changes

เทสต์ที่ URL ของ deployment ใหม่ด้วยสิทธิ์ที่อนุมัติ ตรวจไฟล์ แฮช และการทำงานครบก่อนอนุมัติย้าย traffic เมื่อผ่านให้เลือก **Deployments → Staged deployment → Promote** หรือใช้ CLI `vercel promote <staged-id-or-url>` ถ้าต้องย้อน ให้เลือก **Overview → Production Deployment → Instant Rollback** หรือใช้ `vercel rollback <previous-production-id>` การ Promote และ Rollback ต้องอนุมัติแยกและตรวจ aliases หลังคำสั่ง [Promoting Deployments](https://vercel.com/docs/deployments/promoting-a-deployment#staging-and-promoting-a-production-deployment) · [Instant Rollback](https://vercel.com/docs/instant-rollback)

```mermaid
flowchart LR
    A["New ONNX Model"] --> B["Compatibility Check"]
    B --> C["Update Configuration"]
    C --> D["Prepare Model"]
    D --> E["Test"]
    E --> F["Build"]
    F --> G["New Release Package"]
    G --> H["Staged Production"]
    H --> I["Acceptance Tests"]
    I -->|ผ่านและอนุมัติ| J["Promote"]
    I -->|ไม่ผ่าน| K["หยุด ใช้ Production เดิม"]
    J -->|พบปัญหาหลังเผยแพร่และอนุมัติ| R["Rollback"]
```

## 2. วิธีอธิบายการเปลี่ยนโมเดลให้กรรมการ

**บทพูดประมาณ 2–3 นาที** ข้อความในวงเล็บเป็นจุดให้เปิดไฟล์หรือแสดงคำสั่งบนจอ

*(แสดงคำสั่ง Get-FileHash ใน Terminal แล้วเปิด [model-manifest.json](src/inference/model-manifest.json) ชี้ id, model.bytes, model.sha256 และ model.url)*

“ถ้าผมจะเปลี่ยนโมเดล ผมเริ่มจากไฟล์ ONNX ที่ประเมินแล้วครับ เช็กแฮชกับหลักฐานอนุมัติ แล้วดูว่ารับ input IDs และ attention mask 400 ตำแหน่ง คืน logits สี่ค่า และใช้ tokenizer กับลำดับคลาสที่เว็บคาดไว้ไหม จากนั้นกำหนด ID และ URL ของรุ่นใหม่ใน manifest เพื่อให้เว็บโหลดไฟล์คู่กันและแยก cache ตามรุ่นครับ”

*(เปิด [prepare-model.mjs](scripts/prepare-model.mjs) ค้น W8A32_MODEL_SOURCE และ check แล้วชี้คำสั่ง prepare:model, test และ preview ใน [package.json](package.json))*

“ส่วนนี้อ่านไฟล์จากพาธที่ผมกำหนด แล้วเช็กขนาดและ SHA256 ก่อนเตรียมโมเดลกับไฟล์ที่ต้องใช้ ตอนสอบผมเปิดให้ดูโค้ดหรือใช้ local preview ที่เตรียมไว้เพื่อลองทายได้ครับ การวัดคุณภาพต้องมีผลประเมินของรุ่นใหม่แยกต่างหาก ถ้าเปิด Feedback ก็ต้องให้ทั้ง Edge Function และฐานข้อมูลรู้จัก model ID ใหม่ด้วย และรับรุ่นเก่าไว้ช่วงที่ยังอาจ rollback ครับ”

*(เปิด [ข้อตกลง Release เดิม](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/README.md) แล้วชี้ production inventory และแสดงคำสั่ง staged deploy ในคู่มือโดยยังไม่รัน)*

“ถ้าจะปล่อยจริง ขั้นที่ต้องเตรียมเพิ่มคือแพ็กเกจของ build ใหม่และรายการแฮชที่คืนไฟล์แล้วเทียบได้ครบครับ ตัวสร้างแพ็กเกจที่มีอยู่ล็อกไว้กับไฟล์ production เดิม พอมีแพ็กเกจใหม่ที่ผ่าน review แล้ว ผมจึงใช้ staged production ให้ Vercel สร้าง URL สำหรับทดสอบโดยยังเก็บโดเมนหลักอยู่ที่รุ่นเดิม ถ้าตรวจผ่านและได้รับอนุมัติจึง Promote ครับ ถ้ามีปัญหาหลังเปลี่ยน traffic ก็ใช้ Rollback กลับ Deployment เดิม และตรวจ Feedback อีกครั้ง เพราะฐานข้อมูลไม่ได้ย้อนตามการย้ายโดเมนครับ”

## 3. ตารางไฟล์ที่ต้องแก้เมื่อเปลี่ยนโมเดล

| ไฟล์ | สิ่งที่แก้หรือยืนยันใน Release Working Copy | ทำไม |
| --- | --- | --- |
| [src/inference/model-manifest.json](src/inference/model-manifest.json) | ตั้ง `id` เป็นรุ่นใหม่ ใช้ SHA256 และ bytes ที่อนุมัติใน `model`; ย้าย `model.url`, `tokenizer.url`, `tokenizerConfig.url`, `modelConfig.url` และ `runtime.wasmPath` ไปใต้ `/artifacts/<new-id>/` | `manifest.ts` ตรวจ prefix ของทุกไฟล์ และชื่อ cache ผูกทั้ง ID และ model SHA256 |
| [model-assets/](model-assets/README.md) และ manifest | ตรวจ `tokenizer.json`, `tokenizer_config.json`, `config.json` ให้ตรงรุ่น อัปเดต bytes และ SHA256 ของไฟล์ที่เปลี่ยน `model.tokenizerSha256` ต้องเท่ากับ `tokenizer.sha256` | ให้ normalization, special IDs และลำดับคลาสตรงกับโมเดล |
| [model-assets/runtime-hashes.json](model-assets/runtime-hashes.json) | ย้าย URL ทั้ง `.mjs` และ `.wasm` ให้ตรงกับ `runtime.wasmPath` คง hash/bytes ได้เมื่อใช้ไฟล์และ runtime รุ่นเดิม | preparer ตรวจไฟล์จาก ORT ที่ติดตั้งและ Vite ใช้ URL จากรายการนี้ |
| [manifest.ts](src/inference/manifest.ts), [contract.ts](src/inference/contract.ts), [tokenizer.ts](src/inference/tokenizer.ts), [inferenceWorker.ts](src/workers/inferenceWorker.ts) และ [package.json](package.json) | คงโค้ดเมื่อ contract เดิมผ่าน ถ้าจะเปลี่ยนชื่อ/มิติ tensor, normalization, labels หรือ ORT version ให้ review implementation, dependencies/lockfile และ tests ตามผลกระทบ | ระบบตรวจ contract คงที่และเวอร์ชัน runtime จริง |
| [vite.config.ts](vite.config.ts) และ [prepare-model.mjs](scripts/prepare-model.mjs) | ใช้สองไฟล์นี้ตรวจเส้นทาง `public/artifacts/<new-id>/` และ `dist` ไฟล์ `manifest.json` ที่เสิร์ฟถูกสร้างตาม `id` ขณะ prepare | Vite รวมเฉพาะไฟล์ที่เลือกใน manifest และ runtime list |
| [submit-feedback handler](../supabase/functions/submit-feedback/handler.ts) และ [หลักฐาน migration เดิม](../supabase/migrations/20261112134950_harden_reports.sql) | แก้การรับ ID ใน Edge และเขียน **migration ใหม่** สำหรับ ingestion ที่ฐานข้อมูลโดยคงรุ่นเก่าไว้ตามแผน rollback | frontend ส่ง `model_id` จาก `artifactId` และ backend ตรวจจากทั้งสองชั้น |
| [release locks และ wrapper plan](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/README.md) | จัดทำ inventory และ compressed payload รุ่นใหม่ผ่าน review แยกจาก lock เดิม | ทำให้ reconstruct และตรวจทุกไฟล์ก่อนอัปโหลดได้ |

## 4. ข้อจำกัดและความพร้อมของระบบปัจจุบัน

| ความพร้อม | รายละเอียด |
| --- | --- |
| รองรับอยู่แล้ว | `prepare:model` รับไฟล์ local ผ่าน `W8A32_MODEL_SOURCE` ตรวจไฟล์ตาม manifest และเตรียม versioned assets, `npm test` รัน regression, `npm run build` สร้าง `dist` |
| ต้องแก้ Configuration | artifact ID, URL, bytes, SHA256 ของรุ่นใหม่ รวมถึง tokenizer/config และ runtime URL ให้ตรงกัน รักษา contract เดิมถ้าผลตรวจยืนยันว่าเข้ากัน |
| ต้องเตรียมเพิ่มก่อนเปลี่ยนจริง | ผลประเมินของรุ่นใหม่, การรองรับ `model_id` ทั้ง Edge และ DB ถ้าเปิด Feedback, Release Builder/contract ที่ผ่าน review สำหรับแพ็กเกจใหม่ และ Browser/Security Acceptance สำหรับ deployment ใหม่ |
| ขอบเขตของหลักฐาน | `prepare:model` ตรวจตัวตนไฟล์ การวัดคุณภาพใช้ evaluator แยก สถานะ READY ยืนยันว่า deployment สร้างสำเร็จ ส่วน Acceptance ยืนยันการทำงานจริง การ Rollback บน Vercel สลับไฟล์เว็บและ domains ฐานข้อมูลและ Edge Function อยู่ตาม state ปัจจุบัน |

## 5. Detailed Guide

### A. ขอบเขตของ Release · Read-only

- ใช้ release working copy แยก รักษาโมเดลเดิมและหลักฐานประเมินเดิมไว้
- `npm run prepare:model` ตรวจและเตรียม artifact ที่ตรง manifest เท่านั้น
  ไม่ฝึก ไม่ประเมินคุณภาพ ไม่ยอมรับไฟล์ใหม่เพียงเพราะชื่อเหมือนเดิม และไม่ deploy
- [manual release guide ของ deploy commit `defeed3e`](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/README.md)
  และ `manual-release.mjs` ของรุ่นนั้นล็อกผล production เดิมทั้งหมด 18 assets
  จึงยังไม่ใช่ตัวสร้าง release ของโมเดลใหม่โดยอัตโนมัติ
- ห้ามใช้ compressed payload ของ `preview-package-v3` เดิมเพื่ออ้างว่าเผยแพร่โมเดลใหม่
  เพราะยังบรรจุ build และโมเดลเดิม
- ใช้ validation สำหรับเลือก configuration ไม่วนใช้ final test เดิมเพื่อเลือกโมเดล
  ผลวิจัยรุ่นเดิมไม่ใช่ผลรับรองของโมเดลใหม่

### B. Working Copy และเครื่องมือ · Read-only

ตัวอย่างนี้สมมติว่ามี release working copy และเครื่องมือที่ได้รับการตรวจแล้ว
ไม่ได้สั่งสร้าง branch, ติดตั้ง CLI, merge หรือ push ไป `deploy`
ใช้ Node 24.22.1, npm 11.19.1 และ Vercel CLI 65.12.1 ตาม release เดิม หรือรุ่นใหม่ที่ผ่านการ review แยกแล้ว

```powershell
$ErrorActionPreference = 'Stop'

$ReleaseRoot = 'C:\cs403-release\candidate-v2'
$App = Join-Path $ReleaseRoot 'ai-detection-app'
$NewModel = 'C:\approved-artifacts\model-v2.onnx'

$Node = 'C:\approved-tools\node-v24.22.1-win-x64\node.exe'
$NpmCli = Join-Path (Split-Path -Parent $Node) 'node_modules\npm\bin\npm-cli.js'
$VercelCli = 'C:\approved-tools\vercel\dist\vc.js'

foreach ($Required in @($App, $NewModel, $Node, $NpmCli, $VercelCli)) {
    if (-not (Test-Path -LiteralPath $Required)) {
        throw "Missing approved input: $Required"
    }
}

$env:Path = (Split-Path -Parent $Node) + [IO.Path]::PathSeparator + $env:Path

& $Node --version
if ($LASTEXITCODE -ne 0) { throw 'Node version check failed' }

& $Node $VercelCli --version
if ($LASTEXITCODE -ne 0) { throw 'Vercel CLI version check failed' }

git -C $ReleaseRoot status --short
git -C $ReleaseRoot rev-parse HEAD
```

ตรวจ working tree และ commit ที่จะใช้จริงก่อนทำต่อ หากมีงานที่ไม่เกี่ยวข้องให้รักษาไว้
ไม่ใช้ `git reset`, `git clean`, force-push หรือ merge ประวัติ `main` กับ `deploy` โดยตรง

ตรวจ npm จาก toolchain เดียวกันและบันทึกเวอร์ชันทั้งสามก่อนดำเนินการ ตรวจว่าไฟล์ npm อยู่กับ Node ที่อนุมัติ และเก็บ identity ของ `package-lock.json` ด้วย

```powershell
& $Node $NpmCli --version
if ($LASTEXITCODE -ne 0) { throw 'npm version check failed' }

Get-FileHash -LiteralPath (Join-Path $App 'package-lock.json') -Algorithm SHA256
```

### C. ตรวจโมเดลที่อนุมัติ · Read-only

คำสั่งส่วนนี้อ่านไฟล์ ไม่เปลี่ยนน้ำหนักโมเดล

```powershell
$NewHash = (
    Get-FileHash -LiteralPath $NewModel -Algorithm SHA256
).Hash.ToLowerInvariant()

$NewBytes = (Get-Item -LiteralPath $NewModel).Length

$NewHash
$NewBytes
```

เทียบกับ hash จากหลักฐานอนุมัติของโมเดลใหม่นั้น ไม่ใช่นำ hash ที่เพิ่งคำนวณมาอนุมัติตัวเอง
SHA256 ใช้ยืนยันตัวตนของไฟล์ ไม่ได้พิสูจน์คุณภาพหรือแหล่งที่มาที่น่าเชื่อถือ

```powershell
$ApprovedHash = 'REPLACE_WITH_REVIEWED_64_HEX_SHA256'

if ($ApprovedHash -notmatch '^[0-9a-fA-F]{64}$') {
    throw 'Supply the reviewed hash before continuing'
}

if ($NewHash -ne $ApprovedHash.ToLowerInvariant()) {
    throw 'New model differs from the approved artifact'
}
```

โมเดล production เดิมมี SHA256
`4baa5cb331f6cad7d90492d33c3e9a5bf53a45029ca5a563aaa86f7a46bc84a2`
และขนาด 106,299,948 ไบต์ ค่านี้เป็นหลักฐานของรุ่นเดิม ไม่ใช่ค่า expected ของรุ่นใหม่

เทียบขนาดกับใบอนุมัติด้วย เพื่อให้ค่าที่ใส่ manifest มาจากไฟล์รุ่นเดียวกัน

```powershell
$ApprovedBytes = 'REPLACE_WITH_REVIEWED_BYTE_COUNT'
$ReviewedLength = 0L
if (-not [long]::TryParse($ApprovedBytes, [ref]$ReviewedLength) -or
    $ReviewedLength -le 0 -or $NewBytes -ne $ReviewedLength) {
    throw 'New model byte count differs from the approved artifact'
}
```

### D. Compatibility และ Configuration · Read-only / Local changes

ไม่ควรเขียนสคริปต์เปลี่ยน manifest ทุกช่องโดยอัตโนมัติโดยยังไม่ได้ตรวจโมเดล
รายการต่อไปนี้ต้องผ่านการ review ก่อน `prepare:model`

| ไฟล์หรือส่วน | สิ่งที่ต้องตรวจหรือแก้ |
| --- | --- |
| [model-manifest.json](src/inference/model-manifest.json) | ID รุ่นใหม่, model SHA256/bytes และ URL ของ model/tokenizer/config/manifest แบบมีเวอร์ชัน |
| [runtime-hashes.json](model-assets/runtime-hashes.json) | URL ของ runtime ทุกไฟล์ให้ตรง version directory และ `runtime.wasmPath`; คง hash เดิมได้เฉพาะ runtime bytes เดิม |
| [model-assets](model-assets/README.md) | ตรวจ tokenizer, normalizer, special IDs, config และ label mapping ว่าคู่กับโมเดลจริง |
| [contract.ts](src/inference/contract.ts) | ตรวจ input/output schema และ semantics ของสี่คลาส |
| [vite.config.ts](vite.config.ts) | ตรวจว่ารวม artifact รุ่นใหม่ที่ manifest เลือก และไม่รวมรุ่นเก่าหรือไฟล์ส่วนตัว |
| Release contract ใน deploy source | เตรียม output inventory, compressed payload และ reconstruction evidence ของรุ่นใหม่ |

หากตั้งใจคง inference contract เดิม ต้องตรวจด้วย runtime ที่ตรึงไว้ว่า:

- Inputs: `input_ids` และ `attention_mask` ชนิด INT64 รูปร่าง `[1,400]`
- Output: `logits` ชนิด FP32 รูปร่าง `[1,4]`
- ลำดับคลาส: Human, GPT, Gemini, Other
- 400 ตำแหน่งรวม BOS/EOS; เนื้อหาไม่เกิน 398; right padding และ mask ตรงกัน
- Saved normalization map และ tokenizer bytes จับคู่ถูกต้อง
- ONNX operators รองรับ WASM ของ runtime ที่เลือกจริง ไม่ใช่เพียงเปิดได้ใน Python

ใช้ directory/URL รุ่นใหม่ ไม่แทนไฟล์เดิมที่ URL เดิมและไม่ล้างหลักฐาน cache/release เก่าเพื่อให้ผ่าน
หาก contract เปลี่ยน ต้อง review implementation และผลทดสอบใหม่เพิ่มเติมก่อนเผยแพร่

`validateManifest` ตรวจ schema, contract, labels, type, แฮช tokenizer และ prefix ของ URL ส่วน Worker ตรวจ schema หลังสร้าง session และตรวจ shape ผลจริงตอนรัน `[1,4]` ตรวจด้วย WASM บนข้อมูลที่เตรียมไว้ ถึงแม้ metadata ของ ONNX บางแกนจะเป็น dynamic ก็ต้องทดสอบให้รัน batch `[1,400]` ได้ กฎปัจจุบันใช้ BOS=5, EOS=6, PAD=1 และ mask ของ PAD เป็น 0

ตอนเตรียมไฟล์ `prepare-model.mjs` ตรวจไฟล์ต้นทางและปลายทาง และใช้ไฟล์ที่สร้างแล้วได้เมื่อแฮชกับจำนวนไบต์ถูกต้อง ไฟล์ที่ชื่อชนกันแล้ว bytes ต่างทำให้หยุด เปิด `public/artifacts/<new-id>/manifest.json` หลัง prepare เพื่อตรวจว่าเป็นข้อมูลจาก source manifest ของรุ่นเดียวกัน ตัว Worker เช็กแฮชโมเดล/tokenizer/config ตอนโหลด ส่วน runtime binaries ตรวจที่ขั้น prepare และเทียบ served bytes ใน acceptance [manifest.ts](src/inference/manifest.ts) · [ตัวตรวจ schema](src/inference/contract.ts) · [Worker](src/workers/inferenceWorker.ts)

### E. Feedback model ID · Local changes / External changes

การเปลี่ยน `manifest.id` กระทบมากกว่าการโหลดโมเดล ปัจจุบันมีการตรวจ ID แบบตายตัวที่:

- [Edge Function handler](../supabase/functions/submit-feedback/handler.ts): `MODEL_ID` และ `validateFeedback`
- [migration เดิม](../supabase/migrations/20261112134950_harden_reports.sql): feedback ingestion ตรวจ `model_id`

การแก้เฉพาะ frontend อาจทำให้ inference ผ่านแต่ส่ง Feedback ไม่ได้
ต้องเตรียม compatibility change ที่อนุญาตเฉพาะ model versions ที่ตรวจแล้ว
รักษาการตรวจ schema, probabilities, labels, consent, rate limits และสิทธิ์เดิมทั้งหมด

หากต้องเปลี่ยนฐานข้อมูล ให้สร้างและ review migration ใหม่ อย่าแก้ migration ที่ apply แล้ว
การ apply migration หรือ deploy Edge Function ต้องได้รับอนุมัติแยกจากการแก้ README
ทดสอบด้วย synthetic fixtures เท่านั้น ไม่แก้หรือลบ feedback จริง

เพื่อรองรับ rollback ให้ทดสอบว่า backend รับรุ่นเก่าที่เก็บไว้ได้ด้วย
หากยังไม่ผ่าน compatibility gate ให้หยุด release รุ่น secure หรือจัดทำ inference-only candidate
ที่ปิด Feedback/Admin อย่างชัดเจน ห้ามปิด RLS, CAPTCHA หรือข้าม server validation

จัดแผน compatibility ก่อนเปลี่ยน traffic ให้ DB รู้จัก ID ที่อนุมัติทั้งเก่าและใหม่ จากนั้นตรวจ Edge Function ที่รับรายการเดียวกัน และยืนยันทั้ง old/new ในชุดทดสอบที่ได้รับอนุญาตก่อนเปิด Feedback ของรุ่นใหม่ หาก rollout เป็นคนละช่วงให้ยืนยันว่าเส้นทางเดิมยังส่ง Feedback ได้ระหว่างแต่ละขั้น Backend changes (apply migration, deploy Edge Function, เพิ่ม exact origin หรือ hostname ของ Turnstile) ต้องใช้สิทธิ์และการอนุมัติของงานนั้น หลีกเลี่ยงการแสดง token หรือข้อมูลรายงานจริงใน logs [Feedback transport](src/security/feedbackTransport.ts) · [คู่มือปฏิบัติการ Supabase](security/README.md)

### F. เตรียม assets และตรวจคุณภาพ · Local testing

ทำเฉพาะ release working copy ที่มี input configuration ตรงรุ่นใหม่แล้ว
`npm ci` จะจัด dependencies ใหม่ จึงไม่ควรรันใน working copy ที่มีงานค้างโดยไม่ตรวจ

```powershell
Set-Location -LiteralPath $App

& $Node $NpmCli ci --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }

$env:W8A32_MODEL_SOURCE = $NewModel

& $Node $NpmCli run prepare:model
if ($LASTEXITCODE -ne 0) { throw 'Model preparation failed' }

& $Node $NpmCli test
if ($LASTEXITCODE -ne 0) { throw 'Regression tests failed' }

& $Node '.\node_modules\typescript\bin\tsc' -b --pretty false
if ($LASTEXITCODE -ne 0) { throw 'TypeScript check failed' }

& $Node $NpmCli run lint
if ($LASTEXITCODE -ne 0) { throw 'ESLint failed' }
```

ก่อน build ต้องตั้ง public Vite configuration ที่ผ่านการ review ตาม [application README](README.md)
การไม่มีค่า backend อาจได้ inference-only build ไม่ใช่หลักฐานว่า secure release พร้อม
ห้ามใส่ service-role key, password, JWT หรือ Turnstile secret ใน `VITE_*`
หากใช้ manual release builder ให้ส่ง public configuration ตาม contract ของ builder
แทนการวาง dotenv ในแอป ซึ่ง builder เดิมจะปฏิเสธ

```powershell
& $Node $NpmCli run build
if ($LASTEXITCODE -ne 0) { throw 'Production build failed' }

& $Node $NpmCli run preview
```

`preview` เป็น local server ใช้ Ctrl+C เมื่อทดสอบเสร็จ ไม่ใช่การเผยแพร่ไป Vercel

ชุด tokenizer parity ปัจจุบันต้องมี validation 3,844 ตัวอย่างและ edge cases 15 กรณีในเครื่อง
ใช้ reference เดิมได้เมื่อยืนยันว่าคง tokenizer contract เดิม หากตั้งใจเปลี่ยน tokenizer
ต้องมี protocol และ Python references รุ่นใหม่ที่ตรวจแล้ว ไม่แก้ expected IDs เพียงเพื่อให้ test ผ่าน

นอกจาก `npm test` ต้องมีการประเมินคุณภาพบน validation ด้วย frozen inputs ที่ตรง Python
บันทึก Macro F1, per-class metrics, confusion matrix, latency, memory และ software/input/model hashes
ไม่มี generic `evaluate-model` npm command ในโปรเจกต์นี้ ให้ใช้ evaluator ที่ตรวจแล้วและ output directory ใหม่
ห้ามรัน evaluator เดิมที่เขียนทับหลักฐาน หรือใช้ final test เดิมจัดอันดับ configuration ใหม่

สำหรับ secure build ค่า public ทั้งสี่คือ `VITE_BACKEND_MODE=secure-v1`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` และ `VITE_TURNSTILE_SITE_KEY` ส่งค่าจริงผ่านช่องทาง public config ที่อนุมัติใน environment ของการ build แยกจาก server credentials หากใช้แพ็กเกจแบบ frozen ที่ตรวจไว้ Vercel รันตัว unpack เพื่อคืน bytes ที่ build มาแล้ว ค่าฝั่ง Vite ถูก bundle ตอน build ใน Working Copy จึงต้องยืนยันก่อน freeze

ใน local preview ให้ตรวจโหลดครั้งแรกและโหลดจาก Cache API, worker/WASM, ลำดับคลาสทั้งสี่กับ reference ใหม่, การลองใหม่หลังจำลอง cache เสียหรือโหลดไม่ได้ และสัญญา labels/inputs ข้อมูลการทดสอบของรุ่นเดิมใช้เป็นตัวอย่างวิธีตรวจ สำหรับ runtime/ตำแหน่ง deploy ใหม่ให้บันทึกเวลาและ memory ภายใต้เงื่อนไขที่ระบุชัด

### G. Freeze build และตรวจแพ็กเกจ · Local changes / Local testing

ต้องเตรียม frozen output, inventory และ compressed payload ใหม่จาก build ที่ผ่านการตรวจ
จำนวนไฟล์และ upload size อาจต่างจากรุ่นเดิม อย่าบังคับให้เท่ากับ 18 assets หรือ 23 source files
ให้วัดจาก package จริงและเทียบขีดจำกัด hosting ปัจจุบัน

ตรวจ model copy ที่ build เลือก:

```powershell
$Manifest = Get-Content -LiteralPath '.\src\inference\model-manifest.json' -Raw |
    ConvertFrom-Json

$BuiltRelativePath = $Manifest.model.url.TrimStart('/')
$BuiltModel = Join-Path (Join-Path $App 'dist') $BuiltRelativePath

$BuiltHash = (
    Get-FileHash -LiteralPath $BuiltModel -Algorithm SHA256
).Hash.ToLowerInvariant()

if ($BuiltHash -ne $NewHash -or
    (Get-Item -LiteralPath $BuiltModel).Length -ne $NewBytes) {
    throw 'Built model differs from the approved new model'
}
```

ให้ generator ของ release รุ่นใหม่บันทึก inventory ของทุก output และทุก upload source file
พร้อมตรวจ compressed hash, decoded hash, ขนาด และ independent reconstruction
ต้องผ่าน byte comparison ทั้งชุด ไม่ใช่ตรวจเฉพาะ model.onnx
ตรวจว่าไม่มี dotenv, credentials, raw feedback, private fixtures, datasets หรือ archive ปะปน

นี่เป็น gate ที่ต้องเตรียมเครื่องมือ/contract ใหม่ก่อนทำต่อ ยังไม่มีคำสั่งที่อนุมัติไว้ซึ่งแปลง
`manual-release.mjs` รุ่นเดิมให้รองรับโมเดลใหม่ได้โดยไม่ต้อง review
ห้ามแก้ production inventory เดิมให้ตรงกับผลที่ผิดเพื่อข้าม gate

Package ที่ตรวจแล้วต้องรักษา root-compatible layout สำหรับ Root Directory `ai-detection-app`:

```text
upload-parent/
  .vercelignore
  ai-detection-app/
    .vercelignore
    package.json
    vercel.json
    release.json
    unpack-staging.mjs
    payload/
```

อย่า upload repository root, source worktree, `dist` ที่ไม่มี wrapper/config ที่ตรวจแล้ว
หรือ model archive แทน package นี้ และอย่าเปลี่ยน project Root Directory เพื่อให้คำสั่งผ่าน

เก็บ `dist` และ inventory ของรุ่นใหม่ไว้แยกจากต้นฉบับ แล้วตรวจทุกไฟล์ใน `release.json` ของแพ็กเกจใหม่กับ inventory ที่อนุมัติ ตรวจ SHA256 และจำนวนไบต์ของ Brotli blob ก่อนถอด ตรวจ SHA256 และจำนวนไบต์ของไฟล์ที่ถอดแล้วอีกครั้ง สร้างผลคืนในโฟลเดอร์แยกและเทียบครบทั้งรายชื่อ พาธ และ bytes กับ frozen output โดยใช้ verifier ที่ตรวจแล้วสำหรับรุ่นใหม่นั้น ตัว wrapper เดิมใช้ `node unpack-staging.mjs`, headers ที่ตรวจแล้ว, `dist` เป็น output directory และไม่มี install step เก็บข้อกำหนดเหล่านี้ใน review ของ wrapper รุ่นใหม่ [Production inventory เดิม](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/production-assets.json) · [Compressed contract เดิม](https://github.com/chitipatJampa0947/FinalProject/blob/defeed3e8b2c59732a3c6ca8d9fb1edceee7794b/ai-detection-app/release/upload-release.json)

ตัวเลข upload ให้คิดจากไฟล์ที่จะเลือกจริงรวม metadata และไฟล์ซ่อน เช่น `.vercelignore` แล้วเทียบกับขีดจำกัดของ plan ปัจจุบัน เอกสาร Vercel ระบุขีดจำกัด source upload ของ Hobby ที่ 100 MB และตัวตรวจเดิมใช้เกณฑ์เข้มว่า <100,000,000 ไบต์ ตัวเลขนี้เป็นขนาด upload package ส่วนขนาดหลังถอดไฟล์เป็นอีกค่า [Vercel Limits](https://vercel.com/docs/limits#static-file-uploads)

### H. ตรวจ Vercel และรอบ Release · Read-only

คำสั่งหลังจากนี้ต้องใช้ package รุ่นใหม่ที่ผ่าน gate ข้างต้นแล้ว
ค่าบัญชีและ project มาจาก release เดิม ต้องตรวจปัจจุบันซ้ำ ไม่ถือว่ารายงานเก่าคือ live state

```powershell
$Team = 'chitipat92547-7679s-projects'
$Project = 'prj_ZUQDepdtX522CHRyCl0v1w65qVwL'
$UploadParent = 'C:\reviewed-release-v2\upload-parent'

& $Node $VercelCli whoami
if ($LASTEXITCODE -ne 0) { throw 'Vercel authentication required' }

& $Node $VercelCli project inspect final-project --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Vercel project inspection failed' }

& $Node $VercelCli alias ls --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Alias inspection failed' }
```

ตรวจ project/team ID, Root Directory `ai-detection-app`, Production Branch `deploy`,
protection, Git deployment guards และ ignore rule ปัจจุบัน
บันทึก production deployment ID และ aliases ทั้งสามก่อนทำต่อ
หาก login หมดอายุ ให้เจ้าของ login ด้วยตนเอง ไม่ส่ง token ผ่านแชตหรือใส่ `--token` ในคำสั่ง

```powershell
$PreviousProduction = 'REPLACE_WITH_VERIFIED_CURRENT_PRODUCTION_ID'

& $Node $VercelCli inspect $PreviousProduction --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Previous production inspection failed' }
```

ยืนยัน quota และสิทธิ์ deploy รวมถึง Root Directory, Production Branch, project ID และ protection จาก Dashboard/คำสั่งอ่านอย่างเดียวของ project ที่ระบุ หาก target/plan/guards เปลี่ยนหรือเห็นค่าใช้จ่ายใหม่ให้หยุดและทบทวน ไม่มีการใช้ `vercel link` หรือเปลี่ยน project settings เป็นส่วนหนึ่งของคำสั่งนี้

ตัวอย่างตรวจขนาดของ **upload parent ที่ freeze แล้ว** ให้เทียบผลกับ inventory และขีดจำกัดปัจจุบันก่อนอัปโหลด โฟลเดอร์นี้ต้องมีไฟล์ชุดที่ review เท่านั้น

```powershell
$UploadFiles = @(Get-ChildItem -LiteralPath $UploadParent -Recurse -Force -File)
$UploadBytes = ($UploadFiles | Measure-Object -Property Length -Sum).Sum
if ($UploadFiles.Count -eq 0 -or $UploadBytes -ge 100000000) {
    throw 'Stop: empty package or above the reviewed Hobby upload budget'
}
$UploadBytes
```

CLI 65.12.1 มี `--dry` สำหรับตรวจ source selection ก่อนอัปโหลด ใช้ target และ upload parent เดียวกับคำสั่งจริงด้านล่าง จากนั้นเทียบรายชื่อไฟล์กับ inventory ของแพ็กเกจ หากรายการที่เลือกต่างจากที่อนุมัติให้หยุด การตรวจนี้ยืนยันการเลือกไฟล์ ส่วนการตรวจ build, Git webhook และ aliases ต้องอาศัยหลักฐานของแต่ละขั้น

```powershell
& $Node $VercelCli deploy --prod --skip-domain --project $Project --scope $Team --cwd $UploadParent --dry
if ($LASTEXITCODE -ne 0) { throw 'Vercel source selection check failed' }
```

### I. Staged Production และ acceptance · External changes / Read-only

คำสั่งนี้ upload และ deploy จริง รันหลังอนุมัติ release attempt เท่านั้น
ห้ามเพิ่ม `--force`, `--prebuilt`, เปลี่ยน ignore rule หรือแก้ project settings เพื่อข้ามความล้มเหลว

```powershell
& $Node $VercelCli deploy `
    --prod `
    --skip-domain `
    --project $Project `
    --scope $Team `
    --cwd $UploadParent

if ($LASTEXITCODE -ne 0) { throw 'Stop and preserve deployment evidence' }
```

`--prod --skip-domain` ใช้ Production environment แต่ไม่ auto-assign production domains
ตาม [Vercel deploy documentation](https://vercel.com/docs/cli/deploy#skip-domain)
บันทึก deployment ID, URL และ build logs หาก canceled, upload/build ล้มเหลว หรือขอค่าใช้จ่ายที่ไม่คาดไว้
ให้หยุด ไม่ retry หรือเปลี่ยน configuration เอง

```powershell
$StagedUrl = 'https://REPLACE-WITH-NEW-STAGED-DEPLOYMENT.vercel.app'

& $Node $VercelCli inspect $StagedUrl --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Staged inspection failed' }
```

สถานะ READY ไม่ได้แปลว่า acceptance ผ่าน ต้องตรวจ:

- Protection ของ HTML/model/WASM ก่อนแชร์ URL และใช้ authorized access ทดสอบ
- Served hashes ทุกไฟล์ตรง frozen inventory รุ่นใหม่ รวม model และ tokenizer
- MIME, CSP, cache headers, Worker/WASM และ 400-token inputs
- Predictions/probabilities ตรง reference ของโมเดลใหม่ ไม่บังคับให้ตรงโมเดลเก่า
- Edge/Chrome/Firefox ทั้ง fresh/cache, initialization, latency, sampled memory และ recovery
- Admin negative-access และ synthetic-only Feedback รวม model ID ใหม่และ rollback รุ่นเก่า
- CORS และ Turnstile รองรับ exact hostname/origin ที่ได้รับอนุมัติ โดยไม่ลด protection
- Production aliases ยังคงชี้ deployment เดิม

หากต้องเพิ่ม hostname/origin หรือ credentials ต้องได้รับอนุมัติจากเจ้าของแยก
ห้ามปิด CAPTCHA หรือทำ origin wildcard เพื่อให้ทดสอบผ่าน

ทวนก่อนแชร์ URL ว่า unauthenticated client เข้า HTML, ONNX และ WASM ไม่ได้ หลังได้รับสิทธิ์แล้วตรวจไฟล์ครบ และทวน domain/origin ของ Production ที่จะใช้จริงแยกจาก URL staged ถ้ารอบนี้เป็น inference-only ให้ยืนยันว่าไม่มี Feedback/Admin ที่ทำงานจริงหรือคำขอไป backend ใน Analyze ใน acceptance ของ secure build ให้ตรวจทั้ง case ผ่านและถูกปฏิเสธ และทำความสะอาดเฉพาะ synthetic fixture ที่อนุมัติ เก็บ reports จริงไว้

### J. Promote หลังอนุมัติ · Production changes

หลัง acceptance ผ่านและเจ้าของอนุมัติให้เปลี่ยน traffic จริง จึงรัน:

```powershell
& $Node $VercelCli promote $StagedUrl --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Inspect promotion state before retrying' }

& $Node $VercelCli alias ls --scope $Team
& $Node $VercelCli inspect $StagedUrl --scope $Team
```

เลือก staged Production deployment ที่ทดสอบแล้ว ไม่ใช่ Preview เพราะการ promote Preview
อาจสร้าง production deployment ใหม่ตาม [Vercel promote documentation](https://vercel.com/docs/cli/promote)
ตรวจ hash, inference และ backend บน canonical URL อีกครั้งหลัง promotion
อย่าลบ deployment รุ่นเดิมหรือ artifact รุ่นเดิม

ใน Dashboard ให้เปิด **Deployments** ของโปรเจกต์ → เลือกเมนูของ deployment สถานะ **Staged** ที่ผ่าน acceptance → **Promote** → ตรวจรายชื่อ domains แล้วกดยืนยัน เลือกทำทาง Dashboard หรือ CLI อย่างใดอย่างหนึ่ง จากนั้นรอตรวจสถานะและ canonical URLs ตามลำดับ [Vercel Staging and Promoting](https://vercel.com/docs/deployments/promoting-a-deployment#staging-and-promoting-a-production-deployment)

## 6. Deployment Checklist

- [ ] ใช้ Working Copy และ toolchain ที่ review แล้ว ตรวจ SHA256/bytes กับหลักฐานอนุมัติและเก็บ artifact รุ่นเดิม
- [ ] Manifest, tokenizer/config, runtime, input/output และสี่คลาสตรงกัน ผล Validation ของรุ่นใหม่ผ่านเกณฑ์ที่ตกลงไว้
- [ ] Regression, TypeScript, ESLint, production build และ local browser checks ผ่าน
- [ ] ถ้าเป็น secure release ทั้ง Edge และ DB รับ model ID ใหม่ตามที่อนุมัติ พร้อมรองรับรุ่นก่อนในแผน rollback
- [ ] มี frozen inventory รุ่นใหม่ ถอด compressed payload แยกแล้วแฮชตรงครบ ตรวจขนาดและเลือกเฉพาะ upload parent ที่ review
- [ ] ยืนยัน project/team/root, quota, deployment protection, production ID และ alias mappings ก่อนอัปโหลด
- [ ] อนุมัติ staged deployment แล้ว ได้ deployment ID/URL/READY และตรวจว่า production aliases ยังอยู่ที่รุ่นเดิม
- [ ] ผ่าน Browser และ Security Acceptance ของ build นี้ เก็บหลักฐานและทวน backend origin/hostname ของ production
- [ ] ยืนยัน deployment ที่จะ Promote กับเป้า rollback แล้วขออนุมัติเปลี่ยน traffic แยก ตรวจ aliases และผลการใช้งานหลังเปลี่ยน

## 7. Rollback และหลักฐาน Release

### ย้อน Production เมื่อได้รับอนุมัติ · Production changes

หากมีปัญหาหลัง promotion ให้ตรวจว่ารุ่นก่อนพร้อมใช้งานและอนุมัติ rollback ก่อนรัน:

```powershell
& $Node $VercelCli rollback $PreviousProduction --scope $Team
if ($LASTEXITCODE -ne 0) { throw 'Inspect rollback state before retrying' }

& $Node $VercelCli alias ls --scope $Team
```

Hobby รองรับ rollback ไปยัง production deployment ก่อนหน้าตาม
[Vercel rollback documentation](https://vercel.com/docs/cli/rollback)
ตรวจ eligibility จริงก่อน release อย่าสมมติว่าทุก deployment ในประวัติย้อนกลับได้
การ rollback frontend ไม่ rollback database โดยอัตโนมัติ และห้ามคืน unsafe grants/passcode

ใน Dashboard เปิด **Overview → Production Deployment → Instant Rollback** เลือก deployment ก่อนหน้าที่มีสิทธิ์ย้อน ตรวจ deployment ID และรายการ domains แล้วกด **Confirm Rollback** ใช้ Dashboard หรือ CLI อย่างใดอย่างหนึ่ง จากนั้นตรวจว่า domains ที่ใช้จริงกลับไปที่ deployment นั้น และทดสอบ Analyze, ไฟล์โมเดล/worker, Admin และ Feedback ของ ID รุ่นเก่าตามขอบเขตที่อนุมัติ หาก acceptance ล้มเหลวก่อน Promote ให้คง traffic ที่ deployment เดิมและบันทึกเหตุขัดข้อง [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)

### หลักฐานที่เก็บไว้ต่อ Release · Local changes

- Source commit, Node/npm/CLI/runtime versions และ dependency lock identity
- โมเดลต้นทางที่อนุมัติ SHA256/bytes, tokenizer/config/runtime hashes และ manifest ใหม่
- Validation protocol/results, frozen input identities และ per-class errors
- Build/output/upload inventories, reconstruction checks และ package size
- Browser/authorization/Feedback acceptance พร้อมขอบเขตและ failures ที่ยังเหลือ
- Production baseline, staged deployment ID, promotion/rollback decisions และ alias mappings

เก็บหลักฐานส่วนตัวแยกจาก GitHub ไม่เพิ่ม datasets, model binaries, dotenv, credentials,
browser profiles หรือ feedback จริงด้วย blanket staging
คู่มือนี้เป็นขั้นตอนปฏิบัติ ไม่ใช่หลักฐานว่าโมเดลรุ่นใหม่หรือ deployment ใหม่ผ่านแล้ว
