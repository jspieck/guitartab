import{G as $,B as X}from"./song-builder-4b07e09d.js";import{a as S,l as B,d as R,C,D as U}from"./song-notation-268fcae5.js";import"./editor-core-0cc7a4cb.js";import"./framework-fc3b2ba3.js";import"./shortcuts-76018574.js";import"./vendor-735ae8fb.js";import"./track-bars-4ba28880.js";import"./serialization-20433395.js";const w=`
  q:A2+E3+A3! e:- e:A2+E3+A3 e:D3+A3+D4 q:D3+A3+D4 e:A2p |
  q:G2+D3+G3! e:- e:D3+A3+D4 q:D3+A3+D4 e:C3h e:C#3`,F=e=>Array(e).fill(w).join("|"),n=e=>B($,e,{position:0,shapes:O}),t=e=>B($,`<f> ${e}`,{position:5}),q=e=>B($,e),E=e=>B(X,e,{position:0}),O={A:"x02220",G:"320033",D:"xx0232","F#m":"244222",E:"022100"},A=(e,a,l)=>`[${e}] e:${a}p e:${a}p e:${l}! e:${a}p e:${a}p e:${l}! q:${l}`,I=n(`
  <mf> ${A("A","A2","A2+E3+A3")} | % | ${A("G","G2","G2+D3+G3")} | ${A("D","D3","D3+A3+D4")} |
  ${A("A","A2","A2+E3+A3")} | % | ${A("F#m","F#2","F#2+C#3+F#3")} |
  [E] e:E2p e:E2p e:E2+B2+E3! e:E2p q:E2+B2+E3! q:E2+B2+E3!`),i=e=>`[${e}] q:D! e:D e:U q:U! e:D e:U`,p=e=>`[${e}] q:D! e:D q:U e:U e:D! e:U`,T=n(`
  <f> ${i("D")} | ${p("A")} | ${i("E")} | ${p("F#m")} |
  ${i("D")} | ${p("A")} | [D] q:D! e:D e:U [E] q:D! e:D! e:U | [A] q:D! e:D q:U e:U q:D`),j=t(`
  e:- e:E4/ e:A4 e:B4 q.:C#5~ e:B4 | q:A4 e:F#4 e:E4 h:E4~ |
  e:- e:D4 e:G4 e:A4 q.:B4~ e:A4 | q:F#4 e:E4 e:D4 h:F#4~ |
  e:- e:E4/ e:A4 e:B4 @9 q:C#5 q:E5~ | e:D5 e:C#5 q:B4 h:A4~ |
  @5 e:- e:F#4 e:A4 e:B4 q:C#5 e:B4h e:A4 | h.:B4~ q:-`),H=t(`
  @9 e:- e:A4 e:C#5 e:D5 q.:E5~ e:C#5 | q:B4 e:A4 e:B4 h:A4~ |
  @5 e:- e:D4 e:G4 e:B4 q.:D5/2~ e:B4 | q:A4 e:F#4 e:D4 h:F#4~ |
  @9 e:- e:A4 e:C#5 e:E5 q:F#5 q:E5~ | e:D5 e:C#5 e:B4 e:C#5 h:A4~ |
  @5 q:A4 e:F#4 e:A4 q:C#5 e:B4h e:A4 | q:B4 q:G#4 h:E4~`),L=t(`
  @10 q:F#5! e:F#5h e:E5 q:D5 e:E5 e:F#5 | q.:E5~ e:C#5 h:A4~ |
  @9 q:G#4 e:B4 e:C#5 q:B4 e:G#4 e:B4 | h.:A4~ q:- |
  @10 q:F#5! e:F#5h e:E5 q:D5 e:E5 e:F#5 | @14 q.:E5 e:F#5 h:A5~ |
  @10 e:F#5h e:E5 e:D5 e:F#5 e:E5 e:D5 e:B4 e:G#4/3 | h.:A4~ q:-`),M=t(`
  {solo} q:D4^~ e:E4 e:A4 q:C5c e:A4 e:G4 | e:E4 e:D4h e:C4 e:D4 h:A3~ |
  s:B4h s:A4 s:G4h s:E4 q:D4^~ e:G4 e:A4 q:B4~ | e:A4 e:F#4 e:D4 e:F#4 h:A4~ |
  @14 <ff> e:C#5 e:E5 e:F#5 e:A5 q:B5^~ q:A5 |
  {triplets} e3:A5h e3:F#5 e3:E5 e3:F#5 e3:E5 e3:C#5 h:E5~ |
  @12 q:D5s e:E5/2 e:G5 q.:G5~ e:E5 | e:D5h e:C5 e:A4 e:F#4 h:A4~ |
  @9 s:C#5 s:B4h s:A4 s:F#4 s:C#5 s:B4h s:A4 s:F#4 s:E5h s:C#5 s:B4h s:A4 q:C#5~ |
  @10 e:D5 e:E5 q:F#5~ e:E5h e:D5 q:A4~ |
  @12 q:D5^~ e:E5 e:D5h e:B4 e:A4 q:B4~ | e:E5 e:F#5 @15 e:G#5 e:A5 h:B5~`),x={A:"C#4+E4+A4",G:"B3+D4+G4",D:"D4+F#4+A4","F#m":"C#4+F#4+A4",E:"B3+E4+G#4"},v=(...e)=>e.map(a=>`w:${x[a]}`).join("|"),m=["A","G"].map(e=>`q.:${x[e]} e:${x.D} h:${x.D}`).join("|"),b=e=>`q.:${x[e]} e:${x[e]}. h:${x[e]}`,P=q(`<mp> ${v("A","A","G","D","A","A","F#m","E")}`),N=q(`<mf> ${["D","A","E","F#m","D","A"].map(b).join("|")}
  | h:${x.D} h:${x.E} | ${b("A")}`),s=(e,a)=>`e:${e} e:${e} e:${e} e:${e} e:${e} e:${e} ${a}`,c="q:A1! e:- e:A1 e:D2 q:D2 e:A1 | q:G1! e:- e:D2 q:D2 e:C2 e:C#2",_=E(`
  ${s("A1","e:C#2 e:E2")} | ${s("A1","e:A1 e:G#1")} |
  ${s("G1","e:B1 e:D2")} | ${s("D2","e:C#2 e:B1")} |
  ${s("A1","e:C#2 e:E2")} | ${s("A1","e:G#1 e:G1")} |
  ${s("F#1","e:A1 e:C#2")} | ${s("E1","e:F#1 e:G#1")}`),K=E(`
  q.:D2! e:D2 q:A1 e:C2 e:C#2 | q.:A1! e:A1 q:E2 e:C#2 e:A1 |
  q.:E1! e:E1 q:B1 e:G#1 e:E1 | q.:F#1! e:F#1 q:C#2 e:B1 e:C#2 |
  q.:D2! e:D2 q:F#2 e:E2 e:D2 | q.:A1! e:A1 q:C#2 e:E2 e:C#2 |
  q:D2! e:D2 e:D2 q:E1! e:E1 e:G#1 | q.:A1! e:A1 e:A1 e:B1 e:C2 e:C#2`),D=(e,a)=>R(e,a),d="x.x. x.x. x.x. x.x.",h=(e={})=>D({hat:d,snare:".... X... .... X...",kick:"x... ..x. x.x. ....",...e}),G=()=>h({kick:"x... ..x. x... ..x.",snare:".... X..o .o.. X..."}),u=(e={})=>h({hat:"..x. x.x. x.x. x.x.",crash:"X... .... .... ....",...e}),o=(e={})=>D({ride:"..x. x.x. x.x. x.x.",crash:"X... .... .... ....",snare:".... X... .... X...",kick:"x.x. ..x. x.x. ....",...e},{dynamic:"f"}),r=()=>D({ride:d,snare:".... X... .... X..o",kick:"x... ..x. x.x. ..x."},{dynamic:"f"}),k=()=>D({hat:"x.x. x.x. .... ....",kick:"x... ..x. x... x...",snare:".... X... xxxX ....",tomHigh:".... .... .... xx..",tomLow:".... .... .... ..xx"},{dynamic:"f"}),g=()=>h({snare:".... X... .... X.xx",kick:"x... ..x. x.x. ....",hat:"x.x. x.x. x.x. x..."}),V=[u(),G(),h(),G(),h(),G(),h(),k()],z=[o(),r(),r(),r(),o(),r(),r(),k()],y=e=>({marker:"Verse",bars:8,parts:{rhythm:I,lead:e,organ:P,bass:_,drums:V}}),f={marker:"Chorus",bars:8,parts:{rhythm:T,lead:L,organ:N,bass:K,drums:z}},J={rhythm:{name:"Rhythm Guitar",strings:$,program:29,color:C.green,mix:{volume:88,balance:34,reverb:12}},lead:{name:"Lead Guitar",strings:$,program:29,color:C.red,mix:{volume:112,balance:76,reverb:30}},organ:{name:"Organ",strings:$,program:18,color:C.purple,mix:{volume:50,balance:98,reverb:24,chorus:20}},bass:{name:"Bass",strings:X,program:34,color:C.blue,mix:{volume:92,balance:63}},drums:{name:"Drums",strings:U,program:0,drums:!0,color:C.grey,mix:{volume:65,balance:63,reverb:14}}},Q=[{marker:"Intro",bars:4,bpm:118,parts:{rhythm:n(`<f> {the riff} ${F(2)}`),drums:[D({hat:"x... x... x... x..."},{dynamic:"mp"}),D({hat:"x... x... x... x..."},{dynamic:"mp"}),D({hat:d,kick:"x... .... x... ...."}),D({hat:"x.x. x.x. .... ....",kick:"x... .... x... x...",snare:".... .... x.x. xxXX"})]}},{marker:"Riff",bars:4,parts:{rhythm:n(`<f> ${F(2)}`),lead:t("w:- | h:- e:C5c e:A4h e:G4 e:E4 | w:- | h:- s:D4 s:E4 s:F#4 s:A4 q:D5/2~"),organ:q(`<mf> ${m} | ${m}`),bass:E(`<f> ${c} | ${c}`),drums:[u(),G(),h(),g()]}},y(j),f,{marker:"Riff",bars:4,parts:{rhythm:n(`<f> ${F(2)}`),lead:t("w:- | h:- e:G4 e:A4 q:C5c | w:- | q:- s:A4h s:G4 s:E4 s:D4 h:E4~"),organ:q(`<mf> ${m} | ${m}`),bass:E(`<f> ${c} | ${c}`),drums:[u(),G(),h(),g()]}},y(H),f,{marker:"Solo",bars:12,parts:{rhythm:n(`
      <mf> ${A("A","A2","A2+E3+A3")} | % | ${A("G","G2","G2+D3+G3")} | ${A("D","D3","D3+A3+D4")} |
      ${A("A","A2","A2+E3+A3")} | % | ${A("G","G2","G2+D3+G3")} | ${A("D","D3","D3+A3+D4")} |
      <f> ${i("F#m")} | ${i("D")} | ${i("E")} | [E] q:D! q:D! q:D! e:D! e:U`),lead:M,organ:q(`<mf> ${v("A","A","G","D","A","A","G","D","F#m","D","E","E")}`),bass:E(`
      <f> ${s("A1","e:C#2 e:E2")} | ${s("A1","e:A1 e:G#1")} | ${s("G1","e:B1 e:D2")} | ${s("D2","e:C#2 e:B1")} |
      ${s("A1","e:C#2 e:E2")} | ${s("A1","e:A1 e:G#1")} | ${s("G1","e:B1 e:D2")} | ${s("D2","e:F#2 e:E2")} |
      ${s("F#1","e:A1 e:C#2")} | ${s("D2","e:C#2 e:D2")} | ${s("E2","e:D2 e:B1")} | q:E1! q:E1! q:E1! e:G1 e:G#1`),drums:[o(),r(),r(),r(),o(),r(),r(),r(),o(),r(),o(),D({crash:"X... X... .... ....",kick:"x... x... x... x...",snare:".... .... xxxx XXXX"},{dynamic:"f"})]}},f,{marker:"Outro",bars:5,parts:{rhythm:n(`<f> ${F(2)} | [A] w:Dr!`),lead:t("h:- e:C5c e:A4h e:G4 e:E4 | w:- | q:D4^~ e:E4 e:A4 q:C5c e:A4h e:G4 | e:E4 e:D4h e:C4 e:D4 h:A3~ | w:A3+E4+A4r~"),organ:q(`<mf> ${m} | ${m} | w:${x.A}`),bass:E(`<f> ${c} | ${c} | w:A1r`),drums:[o(),r(),o(),k(),D({crash:"X... .... .... ....",kick:"x... .... .... ...."},{dynamic:"f"})]}}];function De(){return S({title:"Highway Lanterns",subtitle:"Classic rock in A"},{fifths:3},J,Q)}export{De as buildClassicRock};
