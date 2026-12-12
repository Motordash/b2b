import assets from './assets.mjs';
import page from './page.mjs';
var translations = {
  nl: {
    title: "4Tparts is in onderhoud",
    status: "Bestellingen tijdelijk gepauzeerd",
    description: "We schakelen over op een nieuw systeem voor voorraad en bestellingen. Zodra de overstap klaar is, kun je hier weer bestellen.",
    support: "Een vraag over een lopende bestelling?",
    contact: "Mail ons",
    languages: "Taal kiezen"
  },
  fr: {
    title: "4Tparts est en maintenance",
    status: "Commandes temporairement suspendues",
    description: "Nous passons \xE0 un nouveau syst\xE8me de gestion des stocks et des commandes. Vous pourrez \xE0 nouveau commander ici d\xE8s que la transition sera termin\xE9e.",
    support: "Une question sur une commande en cours ?",
    contact: "\xC9crivez-nous",
    languages: "Choisir la langue"
  },
  en: {
    title: "4Tparts is under maintenance",
    status: "Ordering temporarily paused",
    description: "We\u2019re switching to a new system for stock and orders. You\u2019ll be able to order here again as soon as the transition is complete.",
    support: "A question about an existing order?",
    contact: "Email us",
    languages: "Choose a language"
  },
  de: {
    title: "4Tparts wird gewartet",
    status: "Bestellungen vor\xFCbergehend pausiert",
    description: "Wir wechseln zu einem neuen System f\xFCr Lagerbestand und Bestellungen. Sobald die Umstellung abgeschlossen ist, k\xF6nnen Sie hier wieder bestellen.",
    support: "Eine Frage zu einer laufenden Bestellung?",
    contact: "Schreiben Sie uns",
    languages: "Sprache ausw\xE4hlen"
  }
};
var languageLabels = { nl: "NL", fr: "FR", en: "EN", de: "DE" };
function languageFor(request, url) {
  const selected = url.searchParams.get("lang");
  if (Object.hasOwn(translations, selected)) return selected;
  const preferences = (request.headers.get("Accept-Language") || "").split(",").map((entry) => {
    const [tag, weight] = entry.trim().toLowerCase().split(/\s*;\s*q=/);
    return { lang: tag.split("-")[0], quality: weight === void 0 ? 1 : Number(weight) };
  }).filter(({ lang, quality }) => Object.hasOwn(translations, lang) && quality > 0 && quality <= 1).sort((a, b) => b.quality - a.quality);
  return preferences[0]?.lang ?? "nl";
}


const copy = {
  nl: ['Ik heb een toegangscode', 'Toegangscode', 'Portaal openen', 'Ongeldige code. Probeer opnieuw.', 'Te veel pogingen. Wacht een minuut.'],
  fr: ['J’ai un code d’accès', 'Code d’accès', 'Ouvrir le portail', 'Code incorrect. Réessayez.', 'Trop de tentatives. Attendez une minute.'],
  en: ['I have an access code', 'Access code', 'Open portal', 'Invalid code. Try again.', 'Too many attempts. Wait a minute.'],
  de: ['Ich habe einen Zugangscode', 'Zugangscode', 'Portal öffnen', 'Ungültiger Code. Bitte erneut versuchen.', 'Zu viele Versuche. Bitte eine Minute warten.'],
};
const origin = 'https://4tparts.com';
const cookie = '__Host-4tp_access';
const lifetime = 8 * 3600;
const encode = value => new TextEncoder().encode(value);
const secure = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin',
  'X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'};
const now = () => Math.floor(Date.now()/1000);

function maintenance(req, status=503) {
  const lang = languageFor(req,new URL(req.url));
  const [entry,label,enter,bad,wait] = copy[lang];
  const warning = status === 403 ? bad : status === 429 ? wait : '';
  const languageLinks = Object.entries(languageLabels).map(([code,name]) =>
    '<a href="/?lang='+code+'" lang="'+code+'" hreflang="'+code+'"'+(code===lang?' aria-current="true"':'')+'>'+name+'</a>').join('');
  const values = {...translations[lang],languageLinks,lang,entry,label,enter,open:warning?'open':'',
    error:warning?'<p role="alert">'+warning+'</p>':''};
  return new Response(req.method==='HEAD'?null:page.replace(/\{\{(\w+)\}\}/g,(_,key)=>values[key]),{status,
    headers:{...secure,'Content-Type':'text/html; charset=utf-8','Content-Language':lang,Vary:'Accept-Language, Cookie',
      'Content-Security-Policy':"default-src 'none'; img-src https://b2b-frontend-4u8.pages.dev; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}});
}

async function hmac(key) {
  return crypto.subtle.importKey('raw',encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
function bytes(hex) {
  return Uint8Array.from(hex.match(/../g),v=>parseInt(v,16));
}
function hex(data) {
  return Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('');
}
async function valid(request,key) {
  const raw=(request.headers.get('Cookie')||'').split(/;\s*/).find(part=>part.startsWith(cookie+'='));
  if (!raw) return false;
  const match=/^(\d{10})\.([a-f0-9]{64})$/.exec(raw.slice(cookie.length+1));
  return !!match && +match[1]>now() && +match[1]<=now()+lifetime &&
    crypto.subtle.verify('HMAC',key,bytes(match[2]),encode('session:'+match[1]));
}
async function unlock(req,env,key) {
  if (req.headers.get('Origin')!==origin || req.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded'
      || !/^\d{1,3}$/.test(req.headers.get('Content-Length')||'')) return maintenance(req,403);
  const ip=req.headers.get('CF-Connecting-IP');
  if (!ip || !(await env.ATTEMPTS.limit({key:ip})).success) return maintenance(req,429);
  const value = (new URLSearchParams(await req.text()).get('code')||'').trim().toUpperCase().replace(/[- ]/g,'');
  if (!/^[0-9A-F]{20}$/.test(value) || !await crypto.subtle.verify('HMAC',key,bytes(env.CODE_MAC),encode('code:'+value)))
    return maintenance(req,403);
  const expiry=String(now()+lifetime);
  const sig=hex(await crypto.subtle.sign('HMAC',key,encode('session:'+expiry)));
  return new Response(null,{status:303,headers:{...secure,Location:'/auth',
    'Set-Cookie':cookie+'='+expiry+'.'+sig+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+lifetime}});
}

export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if (url.origin!==origin || !env.SESSION_KEY || !env.CODE_MAC || !env.PORTAL_PROXY_KEY || !env.ATTEMPTS || !env.GATEWAY)
      return maintenance(req);
    const key=await hmac(env.SESSION_KEY);
    if (url.pathname==='/_access' && req.method==='POST') return unlock(req,env,key);
    if (!await valid(req,key)) return url.pathname.startsWith('/_portal/') ?
      Response.json({code:'portal/closed'},{status:403,headers:secure}) : maintenance(req);
    if (url.pathname==='/_exit' && req.method==='POST' && req.headers.get('Origin')===origin)
      return new Response(null,{status:303,headers:{...secure,Location:'/', 'Set-Cookie':cookie+'=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict'}});
    if (url.pathname.startsWith('/_portal/')) {
      if (!['GET','HEAD'].includes(req.method) && req.headers.get('Origin')!==origin) return maintenance(req,403);
      const headers=new Headers({'X-Portal-Proxy':env.PORTAL_PROXY_KEY,Origin:origin});
      for(const name of ['Authorization','Content-Type','Accept','Accept-Language','CF-Connecting-IP']) {
        if(req.headers.has(name)) headers.set(name,req.headers.get(name));
      }
      const api=new URL('https://gateway.internal');
      api.pathname=url.pathname.slice('/_portal'.length);
      api.search=url.search;
      const upstream=await env.GATEWAY.fetch(new Request(api.href,{method:req.method,headers,body:req.body,duplex:'half',redirect:'manual'}));
      const res=new Response(upstream.body,upstream);
      for(const [name,value] of Object.entries(secure)) res.headers.set(name,value);
      res.headers.delete('Set-Cookie');
      return res;
    }
    if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:secure});
    const item=Object.hasOwn(assets,url.pathname)?assets[url.pathname]:
      (!url.pathname.startsWith('/assets/') && !url.pathname.includes('.') ? assets['/index.html'] : null);
    if(!item)return new Response(null,{status:404,headers:secure});
    const [type,encoded]=item;
    let data=req.method==='HEAD'?null:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    if (data && type.startsWith('text/html')) {
      const html=new TextDecoder().decode(data);
      if (html.includes('Besloten beheer &middot; Bestellen uit')) {
        const ready=await env.GATEWAY.fetch(new Request('https://gateway.internal/internal/4tparts/preparation',
          {headers:{'X-Portal-Proxy':env.PORTAL_PROXY_KEY}})).then(r=>r.status===204).catch(()=>false);
        if (!ready) data=encode(html.replace('<div id="app">','<div id="app" data-portal-readonly>')
          .replace('Besloten beheer &middot; Bestellen uit','Productiepreview &middot; Alleen bekijken'));
      }
    }
    return new Response(data,{headers:{...secure,'Content-Type':type}});
  }
};
