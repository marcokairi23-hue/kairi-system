const fs=require('fs'),ts=require('typescript'),postcss=require('postcss'),tw=require('tailwindcss'),assert=require('node:assert/strict')
const read=p=>fs.readFileSync(p.startsWith('node_modules/')?'../../'+p:p,'utf8')
async function main(){
 const files=['statusHelpers','TofsyIdentity','OrderCardView','OrderTableView','ArchiveOrderHeader','ArchiveSourceFiles','ArchiveOrderSearch','DraftPreview','ArchiveOrderPage','OrdersList','OrderDetail']
 const src=files.map(f=>read(f==='statusHelpers'?'../../src/lib/statusHelpers.ts':'../../src/pages/orders/'+f+'.tsx'))
 const root='mx-auto w-full max-w-2xl md:max-w-3xl lg:max-w-4xl xl:max-w-5xl px-4 py-5'
 const styles=await postcss([tw({content:[{raw:src.join(' ')+' '+root,extension:'tsx'}],theme:{extend:{colors:{brand:{DEFAULT:'#1F6E6B',dark:'#14504E',light:'#E6F2F1'},block:{customer:'#2743C7',curtains:'#7C3AED',shading:'#EA8C1F',payment:'#1E9E4C'}},fontFamily:{sans:['Heebo','system-ui','sans-serif']}}}})]).process(read('../../src/index.css'),{from:undefined})
 const fixture=JSON.parse(read('fixtures.json'))
 const scripts=[read('node_modules/react/umd/react.production.min.js'),read('node_modules/react-dom/umd/react-dom.production.min.js')]
 scripts.push("const lucide={};(function(exports,require){"+read(require.resolve('lucide-react'))+"})(lucide,()=>React);")
 scripts.push(read('mock.js'))
 for(const [i,f] of files.entries()){
  const c=ts.transpileModule(src[i].replaceAll("import.meta.env.VITE_MAKE_WEBHOOK_URL","undefined"),{reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}})
  assert.equal(c.diagnostics.length,0)
  const id=f==='statusHelpers'?'../../lib/statusHelpers':'./'+f
  scripts.push("modules['"+id+"']={};(function(require,exports){"+c.outputText+"})(k=>modules[k]||emptyModule,modules['"+id+"']);")
 }
 scripts.push(read('render.js'))
 const html=`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>KAIRI · הדגמת כרטיסי הזמנות</title><style>${styles.css}
 #demo{color:white;background:#15504e;padding:12px 16px;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;font-size:14px}
 #demo div{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
 #demo button{padding:6px 10px;border:1px solid #75a6a3;border-radius:7px;font-size:13px}
 #demo button[aria-pressed=true]{color:#144846;background:#fff;border-color:white}
 #demo small{display:block;font-size:12px;color:#dbf9f6}
 </style></head><body><header id="demo"><strong>KAIRI · הדמיה מבודדת<small>נתוני דוגמה בלבד · ללא שמירה או שליחה</small></strong>
 <div><button data-url="/orders">פעילות</button><button data-url="/orders?scope=archive">ארכיון</button><button data-url="/orders/archive/9480">9480</button><button data-url="/orders/archive/9482">9482</button><button data-url="/orders/${fixture['9481'].order_id}">9100</button></div></header>
 <main class="${root}"></main><script type="application/json" id="sample">${JSON.stringify(fixture).replaceAll('<','\\u003c')}</script>`+
 scripts.map(s=>'<script>'+s.replace(/<\/script/gi,'<\\/script')+'</script>').join('')+'</body></html>'
 fs.writeFileSync('KAIRI-03BD-Preview.html',html)
}
main().catch(e=>{console.error(e);process.exitCode=1})