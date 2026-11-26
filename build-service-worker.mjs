// Asset integrity is separate from the normalized agreement-content hash.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=path.dirname(fileURLToPath(import.meta.url));
const files=["terms.mjs","terms-ui.mjs","terms-entry.mjs","terms.css","index.html","styles.css","app.js","model.js","vault.js","csv.js","bank.js","views.js","forms.js","manifest.webmanifest","assets/icon-192.png","assets/icon-512.png","assets/icon-maskable-512.png","assets/apple-touch-180.png","assets/favicon-32.png","assets/PocketQuill-03-wallet.svg","assets/ledger-template.csv","assets/ledger-sample.csv","assets/CSV-FIELD-GUIDE.md","terms.json","privacy.html","privacy.css","consent.mjs","LICENSE","THIRD-PARTY-NOTICES.md"];
const digest=b=>createHash('sha256').update(b).digest('hex');
const hashes=Object.fromEntries(files.map(file=>{let bytes=fs.readFileSync(path.join(root,file));return [file,digest(bytes)];}));
const version=digest(JSON.stringify(hashes)).slice(0,20);
const sw=path.join(root,'sw.js');let text=fs.readFileSync(sw,'utf8');
text=text.replace(/const VERSION = '.*';/,"const VERSION = '"+version+"';").replace(/const assets = .*;/,'const assets = '+JSON.stringify(files)+';');
if(process.argv.includes('--check')){if(text!==fs.readFileSync(sw,'utf8'))throw Error('Service-worker inventory is stale');}else fs.writeFileSync(sw,text);
console.log('PocketQuill asset inventory '+version);
