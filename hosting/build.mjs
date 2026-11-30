import { cp, readFile, writeFile, mkdir } from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await cp('public','dist',{recursive:true});
await cp('hosting/cloud.js','dist/cloud.js');
const path='dist/app.js';
let app=await readFile(path,'utf8');
function replace(before,after) {
  if (!app.includes(before)) throw Error('No se encuentra el punto de integración: '+before);
  app=app.replace(before,()=>after);
}
replace('const app=', "import { cloudApi, cloudPhoto, cloudLogin, resolveCloudCollage } from './cloud.js';\nconst app=");
replace('mountCollage(background, photos);','mountCollage(background, photos, resolveCloudCollage);');
const startApi=app.indexOf('async function api(');
const endApi=app.indexOf('const name=',startApi);
app=app.slice(0,startApi)+`async function api(path,method='GET',data) {
  return cloudApi(path,method,data);
}
const photo=record=>cloudPhoto(record?.photo);
`+app.slice(endApi);
const startLogin=app.indexOf('async function start(){');
const endLogin=app.indexOf('function updateCurrentDay()',startLogin);
if (startLogin<0 || endLogin<0) throw Error('No se encuentra el inicio de sesión');
app=app.slice(0,startLogin)+`async function start() {
  try {
    await refresh();
    screen=['today','calendar','settings'].includes(location.hash.slice(1))?location.hash.slice(1):'today';
    await render();
  } catch (error) {
    app.innerHTML='<main class="auth"><div class="auth-brand">E<span>&</span>N</div><h1>Un diciembre<br><em>para nosotros.</em></h1><section class="auth-card"><h2>Entrar en vuestro calendario</h2><form id="cloud-login"><label class="field-label" for="email">Tu correo</label><input id="email" type="email" autocomplete="email" required><label class="field-label" for="password">Tu contraseña</label><input id="password" type="password" autocomplete="current-password" required><button class="primary">Entrar</button><p id="auth-error" role="status"></p></form></section></main>';
    const status=document.querySelector('#auth-error');
    if (!error.message.includes('Entra para')) status.textContent=error.message;
    document.querySelector('#cloud-login').onsubmit=e=>{
      e.preventDefault();
      guard(async()=>{
        await cloudLogin(document.querySelector('#email').value,document.querySelector('#password').value);
        await start();
      });
    };
  }
}
`+app.slice(endLogin);
replace("register('/sw.js')","register('./sw.js')");
await writeFile(path,app);
const index='dist/index.html';
await writeFile(index,(await readFile(index,'utf8')).replaceAll('href="/','href="./').replaceAll('src="/','src="./'));
const manifest='dist/manifest.webmanifest';
const config=JSON.parse(await readFile(manifest,'utf8'));
for(const field of ['id','start_url','scope']) config[field]='./';
for(const icon of config.icons) icon.src='.'+icon.src;
await writeFile(manifest,JSON.stringify(config));
const sw='dist/sw.js';
await writeFile(sw,(await readFile(sw,'utf8')).replace("['/style.css','/app.js','/icon.svg','/collage.js']", "['style.css','app.js','icon.svg','collage.js','cloud.js'].map(path=>new URL(path,self.registration.scope).pathname)").replace('k!==CACHE','k.startsWith("en-shell-") && k!==CACHE'));
await writeFile('dist/.nojekyll','');
