/* Asistente de la guía IA Responsable.
 *
 * No usa un modelo generativo ni envía datos: busca en el contenido que ya está en la
 * página (constantes de index.html: laws, prin, uses, lat, cases, news...), en
 * data/news.json y en el glosario del sitio, y responde con esos textos, su sección y su
 * fuente. Si se edita el contenido de index.html, las respuestas cambian solas.
 * Lo único escrito aquí son las respuestas a preguntas frecuentes (bloque PREGUNTAS).
 *
 * Partes: 1) texto y sinónimos, 2) base de conocimiento, 3) búsqueda, 4) intenciones,
 * 5) interfaz. Prueba: scripts/check_asistente.cjs
 */
(()=>{
"use strict";
/* Si una constante de index.html cambia de nombre, se omite ese bloque y el resto sigue. */
const from=f=>{try{return f()||[]}catch{return[]}};
const LAWS=from(()=>laws),PRIN=from(()=>prin),USES=from(()=>uses),LAT=from(()=>lat),CASES=from(()=>cases),
 NEWS=from(()=>news),ILIA=from(()=>ilia),REG=from(()=>reg),STAGES=from(()=>stages),CHECKS=from(()=>checks),
 LEVELS=from(()=>levels),DILS=from(()=>dils),CIFRAS=from(()=>cifras),UNITS=from(()=>units),LEXS=from(()=>[LEX])[0]||{};
const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
const plain=s=>{const d=document.createElement("div");d.innerHTML=s;return d.textContent.trim()};
const num=n=>n.toFixed(1).replace(".",",");
const SEC={"#leyes":"Leyes","#principios":"Principios","#riesgo":"Riesgo","#peru":"Perú","#oia":"Oficial de IA","#latam":"América Latina","#marcos":"Marcos","#casos":"Casos","#noticias":"Lo último","#protocolo":"Protocolo","#dilema":"Dilemas","#cifras":"Cifras","#curso":"Recorrido","#fuentes":"Fuentes","#quiz":"Quiz","#gantt":"Plazos del Estado"};

/* ---------- 1. TEXTO ---------- */
const FRASES=[[/inteligencias? artificial(es)?/g,"ia"],[/(la )?union europea|europe[oa]s?|europa/g,"ue"],[/(eu )?ai act|ley (de ia )?(de la )?ue/g,"ue aiact"],[/ee ?uu|estados unidos/g,"eeuu"],[/rr ?hh|recursos humanos/g,"rrhh"],[/iso iec/g,"iso"],[/republica dominicana|rep dominicana/g,"dominicana"],[/sector privado/g,"empresa privada"],[/gen ai|genai/g,"ia generativa"],[/deep fakes?/g,"deepfake"],[/chat ?gpt|gemini|copilot|claude/g,"chatgpt"],[/chat bots?|asistentes? virtual(es)?/g,"chatbot"]];
const norm=s=>{let t=String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();FRASES.forEach(([a,b])=>t=t.replace(new RegExp("\\b(?:"+a.source+")\\b","g"),b));return t};
/* Raíz aproximada: quita plural y vocal final (leyes>ley, riesgos>riesg, sanciones>sancion). */
const stem=w=>{if(/^\d+$/.test(w)||w.length<=4)return w;if(/[^aeiou]es$/.test(w))return w.slice(0,-2);if(/s$/.test(w))w=w.slice(0,-1);return w.length>4&&/[aeo]$/.test(w)?w.slice(0,-1):w};
const VACIAS=new Set("a al algo alguna alguno ante aqui asi aun bajo cada como con contra cual cuales cuando cuanto cuanta cuantos cuantas de del desde donde dos e el ella ellas ellos en entre era eres es esa ese eso esta estan estar este esto estos estas fue ha han hace hacer hacen hago hay hasta la las le les lo los mas me mi mis mucho muy nada ni no nos nuestra nuestro o os otra otro para pero por porque pues puede pueden puedo podemos que quien quienes se sea ser si sin sobre solo son soy su sus tal tambien tan te tiene tienen tener tengo tenemos ti tu tus un una uno unos usted va voy y ya yo debe deben debo dame dime explica explicame cuentame muestrame quiero quisiera saber necesito conocer significa significado definicion define concepto hola favor gracias existe existen habla hablame informacion info acerca tema ver dice dicen decir paso pasa pasaria opinas crees seria podria quisiera ayudame entiendo decidir evitar evito hagan aprobo aprueba salio quiere queremos".split(" "));
const DEBIL=new Set(["ia","ley","norma","normativ","peru","peruan","pais","us","usar","uso","usa","empres","entidad","sistem","aplic","obligatori","caso","guia","2026","2025"]);
const toks=s=>norm(s).split(" ").filter(w=>w&&!VACIAS.has(w)).map(stem);
const SIN={multa:["sancion"],sancion:["multa"],castig:["sancion","multa"],penalidad:["sancion","multa"],prestam:["credit"],scoring:["credit"],financier:["banca","banco"],banco:["banca"],bancari:["banca"],empleo:["rrhh","trabajador","personal"],contratar:["rrhh","seleccion"],contratacion:["rrhh","seleccion"],reclutar:["rrhh","reclutamiento"],reclutamient:["rrhh","seleccion"],postulant:["rrhh","seleccion"],curricul:["rrhh","seleccion"],cv:["rrhh","seleccion"],despedir:["despid","rrhh"],hospital:["salud"],medic:["salud"],clinic:["salud"],pacient:["salud"],escuel:["educacion"],colegi:["educacion"],universidad:["educacion"],discriminacion:["sesgo","equidad"],discriminar:["sesgo","equidad"],discrimin:["sesgo","equidad"],sesgo:["equidad"],sesg:["equidad"],justici:["equidad"],plazo:["fecha"],vigent:["vigencia"],privacidad:["datos"],oia:["oficial"],falla:["error"],fracas:["error","falla"],error:["falla"],telco:["telecom"],operador:["telecom"],luz:["energia"],electric:["energia"],electricidad:["energia"],agua:["energia"],copyright:["autor"],plagi:["autor"],estafa:["fraude"],estaf:["fraude"],suplantacion:["fraude"],juez:["justici","judicial"],juec:["justici","judicial"],alucin:["alucinacion"],inventa:["alucinacion"],invent:["alucinacion"],certificar:["certificacion","iso"],certificad:["certificacion","iso"],puesto:["ranking"],puntaj:["ranking"],elector:["eleccion","jne"],eleccion:["jne"]};
const dist1=(a,b)=>{if(Math.abs(a.length-b.length)>1)return false;let i=0;while(i<a.length&&a[i]===b[i])i++;let x=a.length-1,y=b.length-1;while(x>=i&&y>=i&&a[x]===b[y]){x--;y--}return x-i<1&&y-i<1};

/* ---------- 2. BASE DE CONOCIMIENTO ---------- */
/* Entrada: id, t título, k palabras clave, b texto buscable, sec sección, out() bloques,
   src [texto,url], act [texto,función], next preguntas sugeridas, f facetas para repreguntas.
   Bloques: ["p",texto] ["h",texto] ["ul",[...]] ["kv",[[a,b]]] ["links",[[texto,url,detalle]]] */
const KB=[];
const add=e=>{KB.push(e);return e};
const P=t=>["p",plain(t)],H=t=>["h",t],UL=a=>["ul",a.map(plain)],KV=a=>["kv",a.map(x=>x.map(String).map(plain))];

const LAWK=["31814 ley ia peru principal primera","115 2025 reglamento 31814 ds decreto supremo obligaciones","152 2026 enia estrategia nacional pilares ejes plan","oficial oia directiva 002 responsable","29733 datos personales arco consentimiento anpd","30096 delitos informaticos deepfake fraude ciberdelincuencia voz clonada","aiact ue reglamento 1689 omnibus","unesco recomendacion","iso 42001 certificacion estandar sistema gestion auditoria"];
const LAWN=[["¿Qué exige el reglamento?","¿Quién es la autoridad de IA?"],["¿Qué usos están prohibidos?","¿Qué se considera riesgo alto?","¿Cuáles son los plazos del Estado?"],["¿Cómo se compara el Perú con la región?","¿Qué hace el Oficial de IA?"],["¿Qué hace el Oficial de IA?","¿Una empresa privada debe nombrar un Oficial de IA?"],["¿Puedo poner datos de clientes en ChatGPT?","¿Qué es la privacidad en la IA?"],["¿Qué dice la guía sobre deepfakes?"],["¿En qué se diferencian el Perú y la UE?","¿Qué multas hay?"],["¿Qué diferencia hay entre ley y estándar?"],["¿Por dónde empiezo en mi organización?","¿Qué diferencia hay entre ley y estándar?"]];
LAWS.forEach((L,i)=>add({id:"ley"+i,type:"ley",t:L.t,k:L.c+" "+(LAWK[i]||""),b:[L.fr,L.one,L.obj,L.dir,L.imp,L.ej].join(" "),sec:"#leyes",
 out:()=>[P(L.fr),P(L.imp),KV([["Norma",L.c],...L.d.map(x=>[x[1],x[0]])])],
 f:{obj:()=>[H("Objetivo"),P(L.obj)],dir:()=>[H("A quién aplica"),P(L.dir)],ej:()=>[H("Ejemplo"),P(L.ej)],imp:()=>[H("Qué implica"),P(L.imp)],fecha:()=>[H("Fechas y datos clave"),KV([[L.ks,L.k],...L.d.filter(x=>x[0]!==L.k).map(x=>[x[1],x[0]])])]},
 src:["Texto oficial",L.u],act:["Ver ficha completa",()=>openLaw(i)],next:LAWN[i]}));

const PRK=["sesgo discriminacion justo genero","aviso avisar etiqueta","explicar explicacion decision caja negra","datos personales anonimizar","ataque inyeccion prompt red team ciberseguridad hackeo","humano revisar revertir control","responde equivoca error dano rendicion cuentas culpa responsable","quechua discapacidad brecha accesibilidad","energia agua ambiental huella carbono"];
PRIN.forEach((p,i)=>add({id:"prin"+i,type:"principio",t:p[0],k:"principio "+(PRK[i]||""),b:p.slice(1).join(" "),sec:"#principios",
 out:()=>[P(p[2]),H("Pregunta para la gerencia"),P(p[1]),H("Cómo aplicarlo"),P(p[3]),H("Ejemplo"),P(p[5]),["s","Base: "+p[4]]],
 f:{ej:()=>[H("Ejemplo"),P(p[5])],imp:()=>[H("Cómo aplicarlo"),P(p[3])]},next:["¿Cuáles son los nueve principios?","¿Por dónde empiezo en mi organización?"]}));
if(PRIN.length)add({id:"principios",t:"Los nueve principios",k:"principios etica eticos lista nueve valores cuales",b:"",sec:"#principios",out:()=>[KV(PRIN.map(p=>[p[0],p[1]]))],next:PRIN.slice(0,3).map(p=>"Explícame "+p[0].toLowerCase())});

const LVT={ban:["Uso indebido (prohibido)","Práctica prohibida"],high:["Riesgo alto","Alto riesgo"],warn:["Riesgo aceptable, con transparencia","Riesgo limitado"],ok:["Riesgo aceptable","Riesgo mínimo"]};
const USK=["puntaje social scoring ciudadano credito social","manipular manipulacion vulnerable menores ninos","credito prestamo banca scoring morosidad","rrhh contratar filtrar seleccion despido cv postulante trabajador empleo ascenso ascender promocion desempeno bono","salud diagnostico diagnosticar triaje medico hospital radiografia enfermedad doctor","energia electrica agua infraestructura critica red","programa social subsidio beneficiario bono","chatbot atencion cliente bot","imagen video marketing publicidad sintetico contenido","resumen resumir documento correo productividad redactar informe","spam ticket filtro clasificar correo"];
USES.forEach((u,i)=>add({id:"uso"+i,type:"uso",t:u.n,k:"riesgo "+u.s+" "+(USK[i]||""),b:[u.pe,u.eu,...u.c].join(" "),sec:"#riesgo",
 out:()=>[KV([["Perú",LVT[u.l][0]],["Unión Europea",LVT[u.l][1]]]),P(u.pe),["p","Unión Europea: "+plain(u.eu)],H("Controles mínimos"),UL(u.c),["s","Clasificación orientativa; no reemplaza una opinión legal."]],
 f:{imp:()=>[H("Controles mínimos"),UL(u.c)]},act:["Ver en el clasificador",()=>{showUse(i);go("#riesgo")}],next:u.l==="high"?["¿Es obligatoria la evaluación de impacto?","¿Qué casos reales hay?"]:["¿Qué se considera riesgo alto?","¿Qué usos están prohibidos?"]}));

const regOf=c=>REG.find(r=>r[0]===c),iliaOf=c=>ILIA.find(r=>r[0]===c);
const imdOf=c=>{const r=qa("#imd .hb").find(n=>n.querySelector(".lab")?.textContent===c);return r?r.querySelector(".val").textContent:null};
const stageOf=v=>v===2.5?"Proyecto de ley avanzado":STAGES[v-1];
const countryRows=c=>{const a=[],i=iliaOf(c),r=regOf(c),m=imdOf(c);if(i)a.push(["ILIA 2026",`${num(i[1])} puntos (puesto ${ILIA.indexOf(i)+1} de 20)`]);if(m)a.push(["Ranking IMD 2026",`puesto ${m} de 70`]);if(r)a.push(["Regulación",stageOf(r[1])]);return a};
const PAISES=[...new Set([...LAT.map(x=>x.c),...ILIA.map(x=>x[0]),"Venezuela"])];
const LATN=["Compara Perú y Chile","¿Quién lidera la IA en América Latina?"];
PAISES.forEach(c=>{const L=LAT.find(x=>x.c===c);if(c==="Perú"||!countryRows(c).length&&!L)return;
 add({id:"pais-"+c,type:"pais",t:c,k:"pais regulacion",b:L?L.t:"",sec:"#latam",out:()=>[...(L?[P(L.t)]:[["p","La guía solo registra su posición en los rankings regionales."]]),KV(countryRows(c)),...(L&&LEXS[c]?[H("Ejemplo"),P(LEXS[c])]:[])],next:c==="Chile"?LATN:[`Compara Perú y ${c}`,LATN[1]]})});

const RT={ok:"Buena práctica",bad:"Falla",mix:"Con reservas"};
CASES.forEach((c,i)=>add({id:"caso"+i,type:"caso",t:c.t,k:"caso "+c.s+" "+(/juez|jueces/.test(c.t)?"reemplazar sustituir sentencia fallo juez ":"")+({bad:"error falla",ok:"buena practica acierto"}[c.r]||""),b:c.p+" "+c.l,sec:"#casos",
 out:()=>[["s",`${c.s} · ${RT[c.r]}`],P(c.p),H("Lección de gobernanza"),P(c.l)],src:["Fuente: "+c.f,c.u],next:[`Otros casos de ${c.s}`,"¿Qué casos reales hay?"]}));

CIFRAS.forEach((c,i)=>add({id:"cifra"+i,type:"cifra",t:c.t,k:"cifra dato estadistica "+c.ic,b:[c.h,c.p,c.w].join(" "),sec:"#cifras",out:()=>[["p",`${c.n}. ${c.h}`],P(c.p),P(c.w)],src:["Fuente: "+c.f,c.u]}));
NEWS.forEach((n,i)=>add({id:"nota"+i,type:"nota",t:n.t,k:n.f,b:[n.s,n.i,n.o].join(" "),sec:"#noticias",
 out:()=>[["s",`${n.d} · ${n.r}`],P(n.s),H("Impacto"),P(n.i)],f:{dir:()=>[H("Dirigido a"),P(n.p)],ej:()=>[H("Ejemplo"),P(n.e)],obj:()=>[H("Objetivo"),P(n.o)]},src:["Fuente: "+n.f,n.u]}));
DILS.forEach((d,i)=>add({id:"dilema"+i,type:"dilema",t:"Dilema: "+d.t,k:"dilema etico lente",b:d.x+" "+Object.values(d.l).flat().join(" "),sec:"#dilema",
 out:()=>[P(d.x),H("Qué decisión sugiere cada lente"),KV(Object.entries(d.l).map(([k,v])=>[k,v[1]]))],act:["Abrir el dilema",()=>{q("#dilTabs").children[i]?.click();go("#dilema")}]}));

/* PREGUNTAS: respuestas compuestas con datos de la página. t es la pregunta visible. */
const boxes=()=>qa("#oia .oia-grid .ld-box").map(b=>[...b.querySelectorAll("li")].map(l=>l.textContent));
const usesOf=l=>USES.filter(u=>u.l===l).map(u=>u.n);
const lawSrc=i=>LAWS[i]&&["Texto oficial",LAWS[i].u];
const faq=(id,t,k,sec,out,next,src)=>add({id,type:"faq",t,k,b:"",sec,out,next,src});
faq("multas","¿Qué multas hay por incumplir?","multa sancion incumplir cuanto pagar penalidad infraccion","#marcos",()=>[["p","La guía registra multas para el EU AI Act: hasta 35 millones de euros o 7% de la facturación global."],["p","Para el Perú no detalla un cuadro de multas propio del reglamento de IA. Ese punto debes confirmarlo en el texto oficial del DS 115-2025-PCM."],["p","Según el caso también pueden aplicar la Ley 29733, si hay datos personales, y la Ley 30096, si hay fraude o suplantación."]],["¿Qué dice la Ley 29733?","¿Qué dice la Ley 30096?"],lawSrc(1));
faq("niveles","¿Qué niveles de riesgo existen?","niveles nivel riesgo clasificacion clasifica clasificar categoria piramide tipo","#riesgo",()=>[KV([["Prohibido","Perú: uso indebido. UE: práctica prohibida. Ej.: vigilancia masiva sin base legal o manipulación."],["Alto","Crédito, empleo, salud, educación, infraestructura crítica y programas sociales."],["Transparencia","Chatbots y contenido sintético: avisar que es IA. Perú: aceptable. UE: limitado."],["Bajo","Resúmenes y filtros de spam. Perú: aceptable. UE: mínimo."]]),["p","Cuéntame tu caso (por ejemplo, «filtrar CV con IA») y te digo cómo lo clasifica la guía."]],["¿Qué usos están prohibidos?","¿Qué se considera riesgo alto?"],lawSrc(1));
faq("prohibidos","¿Qué usos de IA están prohibidos?","prohibido prohibe prohibicion indebido ilegal permitido vigilancia masiva letal","#riesgo",()=>[["p","En el Perú el reglamento los llama uso indebido. Incluye la vigilancia masiva sin base legal, los sistemas letales autónomos y la manipulación engañosa."],H("Ejemplos del clasificador"),UL(usesOf("ban")),["p","En la UE son prácticas prohibidas (art. 5) desde febrero de 2025."]],["¿Qué se considera riesgo alto?","¿Qué multas hay?"],lawSrc(1));
faq("alto","¿Qué se considera riesgo alto?","riesgo alto controles considera","#riesgo",()=>[["p","Los sistemas que deciden o influyen sobre derechos, salud o infraestructura crítica. En el clasificador figuran:"],UL(usesOf("high")),H("Qué exige el reglamento"),["p","Registro de cómo funciona el sistema, sus datos y su lógica, supervisión humana y evaluación de impacto previa (obligatoria en entidades públicas)."]],["¿Es obligatoria la evaluación de impacto?","¿Qué usos están prohibidos?"],lawSrc(1));
faq("impacto","¿Es obligatoria la evaluación de impacto?","evaluacion impacto algoritmico obligatoria previa","#riesgo",()=>[["p","Es obligatoria para las entidades públicas. Para el sector privado es voluntaria, aunque recomendable en usos de riesgo alto."],["p","La guía propone que cubra partes interesadas, daños posibles, probabilidad y severidad, controles y riesgo residual."]],["¿Qué se considera riesgo alto?","¿Por dónde empiezo en mi organización?"],lawSrc(1));
faq("oia-hace","¿Qué hace el Oficial de IA?","oficial oia funcion hace rol responsabilidad tarea","#oia",()=>[UL(boxes()[0]||[]),H("Con quién trabaja"),KV(qa("#roles .face.front").slice(1).map(r=>[r.querySelector("b").textContent,r.querySelector("span:not(.hint)").textContent]))],["¿Quién debe designar un Oficial de IA?","¿Qué perfil debe tener el Oficial de IA?"],lawSrc(3));
faq("oia-quien","¿Qué entidades deben designar un Oficial de IA?","oficial oia designar nombrar entidad publica obligada municipalidad ministerio quien","#oia",()=>[UL(boxes()[1]||[]),["p","Lo designa la máxima autoridad administrativa, en 6 a 12 meses según el tipo de entidad."]],["¿Qué hace el Oficial de IA?","¿Una empresa privada debe nombrar un Oficial de IA?"],lawSrc(3));
faq("oia-perfil","¿Qué perfil y plazos tiene el Oficial de IA?","oficial oia perfil requisito bachiller horas plazo designacion capacitacion","#oia",()=>[UL(boxes()[2]||[])],["¿Qué hace el Oficial de IA?"],lawSrc(3));
faq("oia-priv","¿Una empresa privada debe nombrar un Oficial de IA?","oficial oia empresa privada nombrar obligatorio","#oia",()=>[["p","No. Para el sector privado aún no existe un cargo obligatorio equivalente."],["p","Designar un responsable de IA es una buena práctica alineada con ISO/IEC 42001."]],["¿Qué debe cumplir una empresa privada?","¿Qué es ISO/IEC 42001?"],lawSrc(3));
faq("privada","¿Qué debe cumplir una empresa privada?","empresa privada cumplir obligacion negocio pyme compania startup","#leyes",()=>[["p","El reglamento de la Ley 31814 alcanza a todo desarrollador e implementador de IA en el país, también privado."],UL(["No usar IA en los supuestos de uso indebido.","En riesgo alto: registro del funcionamiento, trazabilidad, supervisión humana y transparencia con el cliente.","Si hay datos personales: consentimiento, finalidad y seguridad (Ley 29733).","Si ofrece IA a clientes en Europa: EU AI Act."]),["p","La evaluación de impacto y el Oficial de IA son obligatorios solo en el sector público."]],["¿Qué se considera riesgo alto?","¿Por dónde empiezo en mi organización?"],lawSrc(1));
faq("plazos","¿Cuáles son los plazos del Estado?","plazo fecha limite vencimiento cronograma calendario entidad publica estado gobierno regional local municipalidad vence adecuarse implementar","#gantt",()=>[["p","Plazos máximos contados desde la publicación del reglamento, en setiembre de 2025:"],KV(qa("#gantt .gt-row").map(r=>{const s=r.querySelector(".lab small").textContent,n=r.querySelector(".lab").textContent.replace(s,"");return[n,`${r.querySelector(".gt-bar").textContent} (${s.replace(" · ",", ")})`]}))],["¿Qué perfil debe tener el Oficial de IA?","¿En qué se diferencian el Perú y la UE?"],lawSrc(1));
faq("autoridad","¿Quién es la autoridad de IA en el Perú?","autoridad supervisa supervisar fiscaliza regulador sgtd pcm encargado rector anpd","#leyes",()=>[["p","La Secretaría de Gobierno y Transformación Digital (SGTD) de la PCM es la autoridad técnico-normativa de IA, según el art. 4 de la Ley 31814."],["p","En datos personales la autoridad es la ANPD."]],["¿Qué hace el Oficial de IA?","¿Qué dice la Ley 31814?"],lawSrc(0));
faq("pe-ue","¿En qué se diferencian el Perú y la Unión Europea?","diferencia comparar comparacion peru ue aiact versus vs","#marcos",()=>[["p","Ambos regulan por nivel de riesgo y son obligatorios. Cambian las categorías, las multas y los plazos."],KV([["Categorías","Perú: uso indebido, riesgo alto y aceptable. UE: prohibido, alto, limitado y mínimo."],["En vigor","Perú: 22 ene. 2026. UE: prohibiciones desde feb. 2025; alto riesgo en dic. 2027 y ago. 2028."],["Multas","UE: hasta 35 M€ o 7% de la facturación. Perú: la guía no registra un cuadro específico."],["Oficial de IA","Perú: obligatorio en entidades públicas."]])],["¿Qué dice el EU AI Act?","¿Cuáles son los plazos del Estado?"]);
faq("ley-std","¿Qué diferencia hay entre ley, principio y estándar?","diferencia estandar principio marco hard soft law obligatorio certificable voluntario","#marcos",()=>[["p","Los principios orientan, las leyes obligan y los estándares lo demuestran."],KV(qa("#matrix .mx-row").map(r=>{const c=[...r.children].map(x=>x.textContent.trim());return[r.querySelector("b").textContent,`Obligatorio: ${c[1].toLowerCase()}. Certificable: ${c[2].toLowerCase()}. Ámbito: ${c[4]}.`]}))],["¿Qué es ISO/IEC 42001?","¿Qué es el NIST AI RMF?"]);
faq("nist","¿Qué es el NIST AI RMF?","nist rmf 600 gobernar mapear medir gestionar funciones","#marcos",()=>[["p","Es un marco voluntario de Estados Unidos para gestionar riesgos de IA, de uso global. Tiene cuatro funciones: gobernar, mapear, medir y gestionar."],["p","El perfil NIST AI 600-1 añade 12 riesgos de IA generativa. El protocolo de esta guía se organiza con esas cuatro funciones."]],["¿Por dónde empiezo en mi organización?","¿Qué es ISO/IEC 42001?"],["NIST AI RMF","https://www.nist.gov/itl/ai-risk-management-framework"]);
faq("ocde","¿Qué son los Principios de la OCDE?","ocde oecd principio","#marcos",()=>[["p","Son cinco principios de IA confiable, de 2019 y actualizados en 2024. No son una ley: es un acuerdo de valores entre países adherentes, incluido el Perú."]],["¿Qué es la recomendación de la UNESCO?"],["OCDE","https://oecd.ai/en/ai-principles"]);
faq("empezar","¿Por dónde empiezo en mi organización?","empezar empiezo comenzar primer paso implementar gobernanza protocolo organizacion madurez nivel medir politica interna checklist","#protocolo",()=>[["p","El protocolo de la guía ordena el trabajo en cuatro funciones. Un punto de partida por cada una:"],KV(CHECKS.map(g=>[g[0],g[1][0]])),...(LEVELS[0]?[["p",LEVELS[0][3]]]:[]),["p","Marca lo que ya tienes en el protocolo y verás tu nivel de madurez."]],["¿Qué debe incluir una política de uso de IA?","¿Qué se considera riesgo alto?"]);
faq("politica","¿Qué debe incluir una política de uso de IA?","politica uso generativa incluir contenido redactar interna reglas empleado","#protocolo",()=>[UL(["Usos permitidos, condicionados y prohibidos.","Qué datos nunca se ingresan y qué herramientas están aprobadas.","Un responsable con autoridad para aprobar y detener sistemas.","Aviso cuando alguien interactúa con IA o ve contenido sintético.","Verificación humana de lo generado.","Reporte de incidentes, canal de reclamo y revisión anual."]),["p","En el Estado, aprobar una política institucional de IA es obligatorio según el reglamento."]],["¿Puedo poner datos de clientes en ChatGPT?","¿Por dónde empiezo en mi organización?"]);
faq("chatgpt","¿Puedo poner datos de clientes en ChatGPT?","chatgpt datos cliente pegar subir ingresar confidencial herramienta publica empleado trabajo informacion","#principios",()=>[["p","No en una herramienta pública sin contrato. La guía pide minimizar y anonimizar los datos, y usar solo herramientas aprobadas por la organización."],["p","En 2023 ingenieros de Samsung pegaron código confidencial en ChatGPT y la empresa restringió la IA generativa pública."],["p","Si son datos de personas aplica la Ley 29733: consentimiento, finalidad y seguridad."]],["¿Qué dice la Ley 29733?","¿Qué debe incluir una política de uso de IA?"],lawSrc(4));
faq("avisar","¿Tengo que avisar que mi chatbot es una IA?","avisar aviso informar chatbot cliente transparencia etiquetar","#riesgo",()=>[["p","En el Perú es riesgo aceptable y el principio de transparencia recomienda avisarlo. En la UE es obligatorio informarlo (art. 50 del AI Act)."],["p","Además conviene ofrecer el paso a una persona y revisar lo que promete el bot: en 2024 un tribunal obligó a Air Canada a cumplir un reembolso que su chatbot inventó."]],["¿Qué pasó con Air Canada?","Explícame transparencia"]);
faq("deepfakes","¿Qué dice la guía sobre deepfakes?","deepfake sintetico video falso voz clonada desinformacion suplantacion carcel delito penal denunciar","#leyes",()=>[["p","La Ley 30096 no menciona la IA de forma expresa, pero da base penal para perseguir deepfakes usados en fraude o suplantación de identidad."],["p","En marketing, etiquetar el contenido sintético es buena práctica en el Perú y una obligación en la UE."],["p","En las Elecciones Generales 2026 el JNE detectó más de 700 alertas de desinformación, incluidos videos y audios manipulados."]],["¿Qué dice la Ley 30096?","¿Cómo usó el JNE la IA?"],lawSrc(5));
faq("autor","¿Qué dice la guía sobre derechos de autor?","autor propiedad intelectual licencia plagio copyright obra","#fuentes",()=>[["p","Lo trata como riesgo de la IA generativa: derechos de autor, licencias, atribución y plagio. Recomienda revisar los derechos de autor e imagen antes de publicar contenido generado."],["p","No desarrolla una regla legal peruana específica. Como referencia enlaza el documento de la OMPI."]],["¿Qué riesgo tiene generar imágenes de marketing?"],["OMPI: IA generativa y propiedad intelectual","https://www.wipo.int/publications/en/details.jsp?id=4713"]);
faq("ranking","¿Cómo está el Perú en IA?","peru ranking puesto lugar diagnostico situacion ilia imd posicion talento fortaleza debilidad preparado","#peru",()=>[KV(countryRows("Perú")),H("Fortalezas y debilidades (puesto entre 70 economías)"),KV((rows=>[...rows.slice(0,3),...rows.slice(-3)])(qa("#peDots .dt-row").map(r=>[r.querySelector(".lab").textContent,r.querySelector(".v").textContent]))),["s","Fuentes: CEPAL y CENIA; IMD y Centrum PUCP."]],["Compara Perú y Chile","¿Quién lidera la IA en América Latina?"]);
faq("lider","¿Quién lidera la IA en América Latina?","lidera lider mejor primero latinoamerica america latina region latam ranking ilia pais avanzado","#latam",()=>[["p","Índice Latinoamericano de IA (ILIA 2026), puntaje de 0 a 100:"],KV(ILIA.slice(0,7).map(([c,v],i)=>[`${i+1}. ${c}`,num(v)])),["s","Fuente: CEPAL y CENIA, octubre de 2026."]],["Compara Perú y Chile","¿Qué países tienen ley de IA?"]);
faq("paises-ley","¿Qué países de la región tienen ley de IA?","pais ley region latinoamerica america latina regula regulacion vigente proyecto","#latam",()=>[KV(REG.map(r=>[r[0],`${stageOf(r[1])}. ${r[2]}.`]))],["Compara Perú y Brasil","¿Quién lidera la IA en América Latina?"]);
faq("casos","¿Qué casos reales hay?","casos reales ejemplo lista empresa practica acierto error","#casos",()=>[KV(CASES.map(c=>[c.s,`${c.t} (${RT[c.r].toLowerCase()})`]))],["¿Qué pasó con Air Canada?","Casos de banca"]);
faq("lentes","¿Cuáles son las cuatro lentes éticas?","lente etica deontologico utilitarista virtud cuidado dilema teoria enfoque","#dilema",()=>[KV([["Deontológico","Hay deberes que cumplir sin importar la ganancia."],["Utilitarista","Compara el beneficio total con el daño total."],["Ética de la virtud","Pregunta qué haría una persona íntegra y prudente."],["Ética del cuidado","Mira la relación con la persona más vulnerable."]]),["p","La sección Dilemas aplica las cuatro a tres casos: "+DILS.map(d=>d.t.toLowerCase()).join(", ")+"."]],["Dilema del scoring de crédito"]);
faq("alucinaciones","¿Cómo reducir las alucinaciones?","alucinacion inventar falso error reducir prevenir verificar","#protocolo",()=>[UL(["Verificación humana de lo generado antes de usarlo.","Probar sesgos y alucinaciones con casos reales antes de lanzar.","Limitar los temas que responde el sistema y derivar el resto a una persona.","Medir la tasa de error en producción y fijar un umbral de retiro."]),["p","La guía lo aplica en el dilema del chatbot de salud y en el protocolo."]],["¿Qué pasó con Air Canada?","Dilema del chatbot del Estado en salud"]);
faq("facial","¿Es legal el reconocimiento facial?","reconocimiento facial biometria biometrico camara videovigilancia rostro huella","#riesgo",()=>[["p","La guía no trata el reconocimiento facial de forma específica. Estos son los puntos más cercanos:"],UL(["El reglamento peruano prohíbe la vigilancia masiva sin base legal.","Si el sistema identifica personas usa datos personales y aplica la Ley 29733: consentimiento, finalidad y seguridad."]),["p","Para un caso concreto, revisa el texto oficial del reglamento con tu área legal."]],["¿Qué usos están prohibidos?","¿Qué dice la Ley 29733?"],lawSrc(1));
faq("educacion","¿Qué dice la guía sobre IA en educación?","educacion escuela universidad docente estudiante alumno aula tarea","#riesgo",()=>[["p","Educación está entre los ámbitos de riesgo alto cuando la IA decide sobre personas, y entre los sectores con primer plazo del Estado (set. 2026)."],["p","Un informe del MIT de agosto de 2026 advierte que recurrir de inmediato a la IA puede crear una ilusión de aprendizaje, y pide reglas claras sobre cuándo se permite."]],["¿Cuáles son los plazos del Estado?","¿Qué se considera riesgo alto?"],["UNESCO: IA generativa en educación","https://unesdoc.unesco.org/ark:/48223/pf0000386693"]);
faq("quiz","Quiz de la guía","quiz examen test preguntas evaluar aprendido autoevaluacion","#quiz",()=>[["p","Son preguntas de opción múltiple con explicación. Al final ves tu puntaje y puedes reintentarlo."]],["¿Qué contiene esta guía?"]);
faq("fuentes","Fuentes de la guía","fuente referencia bibliografia enlace origen datos","#fuentes",()=>[["p","La sección Fuentes enlaza los textos oficiales (El Peruano, Congreso, Gob.pe, EUR-Lex), los marcos de UNESCO, OCDE, NIST e ISO, y los informes de CEPAL e IMD."],["p",plain(q("footer .wrap")?.innerHTML||"").replace(/^.*?(Contenido revisado)/,"$1")]],["¿Qué contiene esta guía?","¿Cuáles son las últimas noticias?"]);
faq("guia","¿Qué contiene esta guía?","guia contiene recorrido paso pagina sirve seccion estructura curso taller","#curso",()=>[KV(UNITS.map(u=>[plain(u.t),u.d])),["p","También tiene un quiz, noticias que se revisan cada dos horas y las fuentes oficiales. Es informativa y no constituye asesoría legal."]],["¿Por dónde empiezo en mi organización?","¿Cuáles son los nueve principios?"]);

/* ---------- 3. BÚSQUEDA ---------- */
const index=e=>{e.T=new Set(toks(e.t));e.K=new Set(toks(e.k));e.B=new Set(toks(e.b));e.all=[...new Set([...e.T,...e.K,...e.B])];return e};
let DF=new Map();
const reindex=()=>{DF=new Map();KB.forEach(e=>{index(e);e.all.forEach(w=>DF.set(w,(DF.get(w)||0)+1))})};
const idf=w=>(DEBIL.has(w)?.25:1)*Math.log(1+KB.length/(1+(DF.get(w)||0)));
const field=(e,w)=>e.T.has(w)?3:e.K.has(w)?2.6:e.B.has(w)?1:0;
/* Mejor coincidencia de una palabra: exacta, sinónimo, misma raíz o un error de tipeo. */
const hit=(e,w)=>{let s=field(e,w);if(s>=2.6)return s;(SIN[w]||[]).forEach(x=>{s=Math.max(s,.85*field(e,stem(x)))});if(s||w.length<5||/\d/.test(w))return s;
 for(const v of e.all){if(v.length<5)continue;let k=0;const n=Math.min(v.length,w.length);while(k<n&&v[k]===w[k])k++;if(k>=5&&k/Math.max(v.length,w.length)>=.6)s=Math.max(s,.7*field(e,v));else if(dist1(v,w))s=Math.max(s,.7*field(e,v))}return s};
const search=(words,boost={})=>{const W=[...new Set(words)];if(!W.length)return[];const tot=W.reduce((a,w)=>a+idf(w),0);
 return KB.map(e=>{let s=0,c=0;W.forEach(w=>{const h=hit(e,w);if(h){s+=idf(w)*h;c+=idf(w)*Math.min(1,h/1)}});if(!s)return null;
  const cov=c/tot;let title=0;e.T.forEach(w=>{if(W.includes(w))title++});
  s=s/tot*(.35+.65*cov)+(e.T.size?title/e.T.size:0)*.9;
  return{e,cov,s:s*(boost[e.type]||({faq:1.15,ley:1.1,nota:.75,cifra:.8,dilema:.8,glosario:.85}[e.type]||1))}}).filter(Boolean).sort((a,b)=>b.s-a.s)};

/* ---------- 4. INTENCIONES ---------- */
let live=null,last=null;
const FACETA=[["ej",/\bejemplos?\b/],["dir",/a quien(es)? (se )?(aplica|alcanza|obliga|afecta|va|esta dirigid)|quien(es)? (la |lo )?(debe|deben|tiene que) cumplir/],["fecha",/\bcuando\b|\bfechas?\b|entr(a|o) en vigor|\bvigen(te|cia)\b/],["obj",/\bobjetivos?\b|para que sirve|\bfinalidad\b/],["imp",/que (implica|exige|obliga|controles)|\bobligaciones\b|\bcontroles\b|como (lo |la )?(aplico|aplicar|aplicarlo|cumplo)/]];
const FACW=new Set("ejemplo ejemplos fecha fechas vigor vigente vigencia entra entro objetivo objetivos sirve finalidad implica exige obligaciones controles aplica aplico aplicar aplicarlo cumplo cumplir alcanza obliga afecta dirigido dirigida".split(" "));
const dmy=d=>new Intl.DateTimeFormat("es-PE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"America/Lima"}).format(new Date(d));
const TOPK={normativa:"norma normativa normatividad ley regulacion regular reglamento",privacidad:"privacidad datos personales proteccion",seguridad:"seguridad fraude estafa deepfake ciberseguridad",gobernanza:"gobernanza riesgo politica",etica:"etica derechos sesgo",uso:"uso adopcion capacitacion"};
const newsHits=words=>{if(!live)return[];const W=[...new Set(words)].filter(w=>w!=="ia");const all=live.filter(n=>n.topic&&Date.parse(n.d)<=Date.now()+3e5);if(!W.length)return all;
 return all.map(n=>{const T=n._t||(n._t=new Set(toks(`${n.t} ${n.s||""} ${n.r||""} ${n.f||""} ${TOPK[n.topic]||""}`)));return{n,c:W.filter(w=>T.has(w)||(SIN[w]||[]).some(x=>T.has(stem(x)))).length/W.length}}).filter(x=>x.c>=.6).sort((a,b)=>b.c-a.c||Date.parse(b.n.d)-Date.parse(a.n.d)).map(x=>x.n)};
const newsBlocks=a=>["links",a.slice(0,4).map(n=>[n.t,n.u,`${n.f||"Fuente no indicada"} · ${dmy(n.d)}`])];
const START=["¿Qué usos de IA están prohibidos?","¿Qué riesgo tiene filtrar CV con IA?","¿Qué debe cumplir una empresa privada?","¿Cuáles son los plazos del Estado?","¿Cuáles son las últimas noticias?"];
const answerOf=(e,fac)=>{const f=fac&&e.f&&e.f[fac];last=e;return{t:e.t,b:f?f():e.out(),sec:e.sec,src:e.src,act:e.act,next:e.next||[]}};
const byId=id=>KB.find(e=>e.id===id);

function answer(text,id){
 if(id){const e=byId(id);if(e)return answerOf(e)}
 const n=norm(text),fac=(FACETA.find(f=>f[1].test(n))||[])[0];
 const all=toks(text),core=norm(text).split(" ").filter(w=>w&&!VACIAS.has(w)&&!FACW.has(w)).map(stem);
 if(!n)return{b:[["p","Escribe una pregunta sobre ética, normas o gobernanza de la IA."]],next:START};
 /* saludo, cortesía e identidad */
 if(/^(hola|buen[oa]s?( dias| tardes| noches)?|hey|que tal)\b/.test(n)&&core.length===0)return{b:[["p","Hola. Pregúntame por una ley, un principio, un país o el riesgo de un uso concreto de IA."]],next:START};
 if(/^(muchas )?gracias|^(ok|listo|perfecto|genial|entendido)$/.test(n)&&core.length<2)return{b:[["p","De nada. Si tienes otra duda sobre la guía, escríbela aquí."]],next:[]};
 if(/(quien|que) eres|quien te (creo|hizo)|eres (una? )?(ia|bot|robot|persona|humano|chatgpt|chatbot)|como (funcionas|respondes)|que (puedes|sabes) hacer|^ayuda$/.test(n))return{b:[["p","Soy un asistente automático, no una persona. Busco en el contenido de esta guía, en sus noticias y en el glosario del sitio, y muestro la sección y la fuente."],["p","No genero texto con un modelo de lenguaje ni envío tus preguntas a ningún servidor. Tampoco doy asesoría legal."]],next:START};
 /* noticias en vivo */
 if(/\b(noticias?|novedad(es)?|actualidad|ultim[oa]s?|recientes?)\b|que (paso|cambio|hay de nuevo)/.test(n)&&!/paso con/.test(n)){
  const w=core.filter(x=>!/^(notici|noveda|actualidad|ultim|recient|nuev|cambio|paso|seman|hoy|mes|dia)/.test(x));
  if(!live)return{b:[["p","No pude cargar las noticias en este momento. Puedes revisarlas en la sección Lo último."]],sec:"#noticias",next:[]};
  const h=newsHits(w);
  return h.length?{t:"Noticias recientes",b:[newsBlocks(h),["s","Titulares recogidos automáticamente. Verifica cada dato en la publicación original."]],sec:"#noticias",next:["Noticias sobre deepfakes","Noticias de normativa en Perú"]}:{b:[["p","No hay noticias de los últimos 30 días sobre ese tema."]],sec:"#noticias",next:["¿Cuáles son las últimas noticias?"]}}
 /* comparación de países */
 const at=c=>n.search(new RegExp("\\b"+norm(c)+"\\b")),cs=PAISES.filter(c=>at(c)>=0).sort((a,b)=>at(a)-at(b));
 if(cs.length>1){last=null;return{t:cs.slice(0,-1).join(", ")+" y "+cs[cs.length-1],b:cs.flatMap(c=>{const L=LAT.find(x=>x.c===c);return[H(c),KV(countryRows(c)),...(L?[P(L.t)]:[])]}),sec:"#latam",next:["¿Quién lidera la IA en América Latina?","¿Qué países tienen ley de IA?"]}}
 /* casos por sector */
 if(/\bcasos?\b/.test(n)&&!/\bcaso de uso\b/.test(n)){const S=[...new Set(CASES.map(c=>c.s))].find(s=>{const k=stem(norm(s).split(" ").pop());return core.some(w=>w===k||(SIN[w]||[]).some(x=>stem(x)===k))});
  if(S){last=null;const L=CASES.filter(c=>c.s===S);return{t:"Casos de "+S,b:[KV(L.map(c=>[RT[c.r],c.t]))],sec:"#casos",next:L.slice(0,4).map(c=>c.t)}}}
 /* repregunta sobre la respuesta anterior: «¿y a quién aplica?», «dame un ejemplo» */
 const gen=core.filter(w=>!DEBIL.has(w));
 if(last&&fac&&!gen.length&&!/\d/.test(n)&&!/^(que )?(ley|reglamento)/.test(n)){if(last.f&&last.f[fac])return answerOf(last,fac);return answerOf(last)}
 /* una ley citada por número, o «la ley» a secas; el reglamento se busca aparte */
 if(!/reglament/.test(n)){const m=n.match(/\b(31814|29733|30096)\b/),i=m?LAWS.findIndex(L=>L.c.includes(m[1])):!gen.length&&/\bley\b/.test(n)&&!cs.some(c=>c!=="Perú")&&!/\bue\b|empresa|cumpl|\bpais/.test(n)?0:-1;
  if(i>=0&&byId("ley"+i)&&!/multa|sancion/.test(n))return answerOf(byId("ley"+i),fac)}
 /* búsqueda; «¿qué riesgo tiene…?» o «¿puedo usar IA para…?» prioriza el clasificador */
 const risk=/\briesgos?\b|puedo usar|podemos usar|se puede|esta permitid|es legal|(usar|usa|usamos|uso) ia (para|en)\b/.test(n);
 const w=(gen.length?core:all).filter(x=>x!=="ia");
 if(!w.length&&/\bia\b/.test(n)){const e=byId("glo-AI");if(e)return answerOf(e)}
 const spec=risk?gen.filter(x=>!/^(riesg|permitid|legal|nivel)/.test(x)):[];
 const def=/^(y )?que (es|son|significa)|definicion|concepto de/.test(n);
 let r=search(spec.length?spec:w,spec.length?{uso:1.6,nota:.25}:def?{glosario:1.2}:{});
 const top=r[0];
 if(!top||top.cov<.5||top.s<.95){
  const g=gen.filter(x=>x!=="ia"),h=g.length>1||g.length&&all.length<2?newsHits(g):[];last=null;
  const near=r.filter(x=>x.cov>=.3).slice(0,3).map(x=>({q:x.e.t,id:x.e.id}));
  if(h.length)return{b:[["p","La guía no trata ese tema, pero hay noticias recientes relacionadas:"],newsBlocks(h)],sec:"#noticias",next:near};
  return{b:[["p","No encontré eso en la guía, y prefiero no inventar una respuesta."],["p",risk?"Prueba describiendo el uso en pocas palabras, por ejemplo «evaluar créditos» o «chatbot de atención».":near.length?"Quizá te sirva alguno de estos temas:":"Cubro leyes de IA del Perú y la región, principios éticos, niveles de riesgo, casos reales y noticias."]],next:near.length?near:START}}
 const a=answerOf(top.e,fac);
 const more=r.slice(1,6).filter(x=>x.s>top.s*.72&&x.cov>=.5&&x.e.t!==top.e.t).slice(0,2).map(x=>({q:x.e.t,id:x.e.id}));
 a.next=[...more,...a.next].filter((x,i,z)=>z.findIndex(y=>(y.q||y)===(x.q||x))===i&&(x.q||x)!==text).slice(0,4);
 return a}

/* ---------- 5. INTERFAZ ---------- */
const mk=(t,a={},...kids)=>{const e=document.createElement(t);for(const k in a){if(k==="on")for(const ev in a.on)e.addEventListener(ev,a.on[ev]);else if(a[k]!=null&&a[k]!==false)e.setAttribute(k,a[k]===true?"":a[k])}e.append(...kids.filter(k=>k!=null));return e};
const svg=d=>{const s=document.createElement("span");s.style.display="contents";s.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;return s};
const safe=u=>{try{const x=new URL(u,location.href);return /^https?:$/.test(x.protocol)?x.href:null}catch{return null}};
const ext=(t,u)=>{const h=safe(u);return h?mk("a",{href:h,target:"_blank",rel:"noopener noreferrer"},t):document.createTextNode(t)};
const small=matchMedia("(max-width:620px)");
const go=s=>{if(small.matches)close();q(s)?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"})};

const log=mk("div",{class:"ar-log",role:"log","aria-live":"polite","aria-label":"Conversación",tabindex:"0"});
const input=mk("input",{type:"text",id:"arInput",placeholder:"Escribe tu pregunta","aria-label":"Escribe tu pregunta",autocomplete:"off",maxlength:"300",enterkeyhint:"send"});
const form=mk("form",{class:"ar-form",on:{submit:e=>{e.preventDefault();const v=input.value.trim();if(!v)return;input.value="";ask(v)}}},input,mk("button",{type:"submit","aria-label":"Enviar pregunta"},svg('<path d="M4 12h15M13 6l6 6-6 6"/>')));
const panel=mk("div",{class:"ar-panel",id:"arPanel",role:"dialog","aria-labelledby":"arTitle",hidden:true},
 mk("div",{class:"ar-head"},mk("img",{src:"img/asistente.svg",alt:"",width:"40",height:"40"}),mk("div",{},mk("h2",{id:"arTitle"},"Asistente IA Responsable"),mk("p",{},"Responde con el contenido de esta guía")),
  mk("button",{class:"ar-ib",type:"button","aria-label":"Borrar conversación",title:"Borrar conversación",on:{click:()=>{hist=[];last=null;save();log.replaceChildren();hello();input.focus()}}},svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')),
  mk("button",{class:"ar-ib",type:"button","aria-label":"Cerrar asistente",title:"Cerrar",on:{click:()=>close()}},svg('<path d="M6 6l12 12M18 6L6 18"/>'))),
 log,form,mk("p",{class:"ar-note"},"Asistente automático. Información orientativa, no es asesoría legal."));
const fab=mk("button",{class:"ar-fab",type:"button","aria-label":"Abrir el asistente de la guía","aria-expanded":"false","aria-controls":"arPanel",on:{click:()=>open()}},mk("img",{src:"img/asistente.svg",alt:"",width:"42",height:"42"}),mk("span",{},"Pregúntale a la guía"));

const block=([k,v])=>k==="h"?mk("h4",{},v):k==="s"?mk("small",{},v):k==="ul"?mk("ul",{},...v.map(x=>mk("li",{},x))):
 k==="kv"?mk("dl",{class:v.some(x=>x[0].length>24)?"ar-wide":null},...v.map(([a,b])=>mk("div",{},mk("dt",{},a),mk("dd",{},b)))):
 k==="links"?mk("ul",{},...v.map(([t,u,d])=>mk("li",{},ext(t,u),mk("small",{},d)))):mk("p",{},v);
const chips=a=>a&&a.length?mk("div",{class:"ar-next"},...a.map(x=>{const o=typeof x==="string"?{q:x}:x;return mk("button",{type:"button",on:{click:()=>ask(o.q,o.id)}},o.q)})):null;
const bot=a=>{const foot=[];if(a.act)foot.push(mk("button",{type:"button",on:{click:a.act[1]}},a.act[0]));
 if(a.sec&&q(a.sec))foot.push(mk("button",{type:"button",on:{click:()=>go(a.sec)}},"Ir a "+(SEC[a.sec]||"la sección")));
 if(a.src)foot.push(ext(a.src[0],a.src[1]));
 log.querySelectorAll(".ar-next").forEach(n=>n.remove());
 const m=mk("div",{class:"ar-bot"},a.t?mk("h3",{},a.t):null,...a.b.map(block),foot.length?mk("div",{class:"ar-src"},...foot):null);
 log.append(m);const c=chips(a.next);if(c)log.append(c);return m};
const hello=()=>bot({b:[["p","Hola. Soy el asistente automático de esta guía. Pregúntame por leyes, principios, riesgos, plazos, países o noticias de IA."]],next:START});

/* La página se recarga sola cuando hay un corte nuevo: se guardan las preguntas de la
   pestaña (sessionStorage) y se vuelven a responder al cargar. */
const KEY="iar-asistente";let hist=[],isOpen=false,ready=null;
const save=()=>{try{sessionStorage.setItem(KEY,JSON.stringify({hist:hist.slice(-12),open:isOpen}))}catch{}};
const exchange=(t,id)=>{const u=mk("div",{class:"ar-me"},t);log.append(u);let a;try{a=answer(t,id)}catch(err){console.error(err);a={b:[["p","No pude preparar esa respuesta. Prueba con otras palabras o revisa la sección Fuentes."]],sec:"#fuentes",next:START}}bot(a);return u};
/* data/news.json y el glosario se piden solo al abrir el asistente. */
const load=()=>ready||(ready=Promise.all([
 fetch("data/news.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(d&&Array.isArray(d.items))live=d.items.filter(n=>n&&n.t&&Number.isFinite(Date.parse(n.d))).sort((a,b)=>Date.parse(b.d)-Date.parse(a.d))}).catch(()=>{}),
 fetch("../content/glossary.json").then(r=>r.ok?r.json():null).then(d=>{(d&&d.terms||[]).forEach(g=>add({id:"glo-"+g.term,type:"glosario",t:g.es||g.term,k:g.term+" "+(g.es||""),b:g.short,out:()=>[P(g.short),H("Por qué importa"),P(g.why),H("Ejemplo"),P(g.example)],f:{ej:()=>[H("Ejemplo"),P(g.example)]},src:["Glosario de IA Radar","../glosario.html"],next:[]}))}).catch(()=>{})
]).then(reindex));
async function ask(t,id){await load();hist.push({q:t,id});save();const u=exchange(t,id);log.scrollTop=u.offsetTop-log.offsetTop-12}
const fit=()=>{const v=window.visualViewport;if(!v||!isOpen)return;panel.style.setProperty("--ar-h",v.height+"px");panel.style.setProperty("--ar-top",v.offsetTop+"px")};
async function open(focus=true){if(isOpen)return;isOpen=true;panel.hidden=false;document.documentElement.classList.add("ar-open");fab.setAttribute("aria-expanded","true");fit();save();
 if(focus)(small.matches?log:input).focus({preventScroll:true});
 if(!log.childElementCount){hello();if(hist.length){await load();hist.forEach(h=>exchange(h.q,h.id));log.scrollTop=log.scrollHeight}}load()}
function close(){if(!isOpen)return;isOpen=false;panel.hidden=true;document.documentElement.classList.remove("ar-open");fab.setAttribute("aria-expanded","false");save();fab.focus({preventScroll:true})}
panel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();close()}
 if(e.key==="Tab"&&small.matches){const f=[...panel.querySelectorAll("button,a[href],input,[tabindex='0']")];const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}});
if(window.visualViewport){visualViewport.addEventListener("resize",fit);visualViewport.addEventListener("scroll",fit)}
const shrink=()=>fab.classList.toggle("min",scrollY>300);addEventListener("scroll",shrink,{passive:true});

reindex();document.body.append(fab,panel);shrink();
try{const s=JSON.parse(sessionStorage.getItem(KEY)||"null");if(s){hist=Array.isArray(s.hist)?s.hist:[];if(s.open)open(false)}}catch{}
/* Para scripts/check_asistente.cjs */
window.__asistente={load,answer,reset:()=>{last=null},size:()=>KB.length,ids:()=>KB.map(e=>e.id),last:()=>last&&last.id};
})();
