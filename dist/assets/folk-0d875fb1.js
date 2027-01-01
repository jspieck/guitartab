import{G as o,B as f}from"./song-builder-4b07e09d.js";import{t as i,a as k,l as m,d,C as s,D as T}from"./song-notation-268fcae5.js";import"./editor-core-0cc7a4cb.js";import"./framework-fc3b2ba3.js";import"./shortcuts-76018574.js";import"./vendor-735ae8fb.js";import"./track-bars-4ba28880.js";import"./serialization-20433395.js";const x=[55,62,69,76],v={G:"320003",C:"x32010",Em:"022000",D:"xx0232",Am:"x02210",Bm:"x24432"},c=["G","G","C","G","Em","C","D","D","G","G","C","G","Am","D","G","G"],p=["Em","Bm","C","G","Em","Bm","C","D","G","D","Em","C","G","D","G","G"],r=q=>m(o,q,{shapes:v,quarters:3}),B=q=>m(o,q,{quarters:3}),G=q=>m(x,q,{quarters:3,position:0}),h=q=>m(f,q,{quarters:3,position:0}),g=(q,e)=>q.map((l,n)=>`${n>0&&q[n-1]===l?"":`[${l}]`} ${e(n)}`).join("|"),a=q=>g(q,e=>e%2===0?"e:Rr e:3r e:2r e:1r e:2r e:3r":"q:R+1r e:3r e:2r e:1r e:2r"),E=q=>g(q,e=>e%2===0?"q:R! q:D e:D e:U":"q:R! e:D e:U q:D"),C=B(`
  <mf> h:B4 q:D5 | q.:D5 e:C5 q:B4 | h:C5 q:E5 | h.:D5~ |
  q:G5 q.:F#5 e:E5 | q:E5 q:D5 q:C5 | h:A4 q:B4 | h.:A4~ |
  h:B4 q:D5 | q.:D5 e:C5 q:B4 | q:C5 q:D5 q:E5 | h:D5 q:B4 |
  q:C5 q.:B4 e:A4 | q:F#4 q:G4 q:A4 | h.:G4~ | h:= q:-`),b=B(`
  <mf> h:G5 q:F#5 | h:F#5 q:D5 | h:E5 q:D5 | h.:B4~ |
  h:G5 q:A5 | q.:F#5 e:E5 q:D5 | q:E5 q:G5 q:E5 | h.:F#5~ |
  q:G5 q:D5 q:B4 | q:A4 q:D5 q:F#5 | h:G5 q:E5 | q:E5 q:D5 q:C5 |
  h:B4 q:D5 | q.:C5 e:B4 q:A4 | h.:G4~ | h:= q:-`),R=G(`
  <mp> h:G4/ q:B4 | q.:B4 e:A4 q:G4 | h:E4 q:G4 | h.:B4~ |
  q:B4 q.:A4 e:G4 | q:G4 q:F#4 q:E4 | h:F#4 q:G4 | h.:F#4~ |
  h:G4/ q:B4 | q.:B4 e:A4 q:G4 | q:E4 q:F#4 q:G4 | h:B4 q:G4 |
  q:E4 q.:G4 e:F#4 | q:D4 q:E4 q:F#4 | h.:B3~ | h:= q:-`),S=G(`
  <mf> h:B4/ q:A4 | h:F#4 q:B4 | h:G4 q:E4 | h.:G4~ |
  h:B4/ q:D5 | q.:D5 e:C#5 q:B4 | q:C5 q:E5 q:C5 | h.:D5~ |
  q:B4/ q:G4 q:D4 | q:F#4 q:A4 q:D5 | h:B4 q:G4 | q:G4 q:F#4 q:E4 |
  h:G4 q:B4 | q.:A4 e:G4 q:F#4 | h.:D4~ | h:= q:-`),$=G(`
  <p> h.:G4< | h.:= | h.:E4 | h.:D4 | h.:E4 | h.:G4 | h.:F#4 | h.:= |
  h.:G4 | h.:= | h.:E4 | h.:D4 | h.:E4 | h.:D4 | h.:B3 | h.:=`),F=`
  h:G1 q:D2 | h:G1 q:B1 | h:C2 q:E2 | h:G1 q:F#1 | h:E1 q:B1 | h:C2 q:G1 | h:D2 q:A1 | q:D2 q:C2 q:A1 |
  h:G1 q:D2 | h:G1 q:B1 | h:C2 q:E2 | h:G1 q:G#1 | h:A1 q:C2 | h:D2 q:F#1 | h:G1 q:D2 | q:G1 q:D2 q:B1`,A=`
  h:E1 q:B1 | h:B1 q:F#1 | h:C2 q:E2 | h:G1 q:B1 | h:E1 q:B1 | h:B1 q:F#1 | h:C2 q:C#2 | q:D2 q:C2 q:A1 |
  h:G1 q:D2 | h:D2 q:F#1 | h:E1 q:B1 | h:C2 q:G1 | h:G1 q:B1 | h:D2 q:F#1 | h:G1 q:D2 | h:G1 q:-`,t=(q={})=>d({kick:"x... .... ....",tambourine:".... x... x...",...q},{quarters:3,dynamic:"mp"}),D=()=>t({tambourine:".... x... x.x.",kick:"x... .... ..x."}),I=()=>d({kick:"x... .... ....",floor:".... x.x. xxx."},{quarters:3,dynamic:"mp"}),u=()=>[t(),D(),t(),D(),t(),D(),t(),I()],U=["G","C","G","D","Em","C","D","D"],y={guitar:{name:"Acoustic Guitar",strings:o,program:25,color:s.green,mix:{volume:96,balance:46,reverb:16}},flute:{name:"Flute",strings:o,program:73,color:s.orange,mix:{volume:52,balance:74,reverb:38}},fiddle:{name:"Fiddle",strings:x,program:110,color:s.red,mix:{volume:84,balance:92,reverb:34}},bass:{name:"Upright Bass",strings:f,program:32,color:s.blue,mix:{volume:90,balance:60,reverb:8}},percussion:{name:"Percussion",strings:T,program:0,drums:!0,color:s.grey,mix:{volume:72,balance:63,reverb:20}}},N=[{marker:"Intro",bars:8,bpm:126,quarters:3,parts:{guitar:r(`<mp> {fingerpicked} ${a(U)}`)}},{marker:"Tune A",bars:16,quarters:3,repeat:!0,parts:{guitar:r(`<mp> ${a(c)}`),flute:C,fiddle:$,bass:h(`<mp> ${F}`)}},{marker:"Tune B",bars:16,quarters:3,parts:{guitar:r(`<mf> {bass note and strum} ${E(p)}`),flute:b,bass:h(A),percussion:i(2,u())}},{marker:"Tune A, in harmony",bars:16,quarters:3,parts:{guitar:r(`<mf> ${a(c)}`),flute:C,fiddle:R,bass:h(F),percussion:i(2,u())}},{marker:"Tune B, in harmony",bars:16,quarters:3,parts:{guitar:r(`<f> ${E(p)}`),flute:b,fiddle:S,bass:h(A),percussion:i(2,u())}},{marker:"Outro",bars:8,bpm:112,quarters:3,parts:{guitar:r(`<mp> ${a(["C","D","G","Em","C","D"])} | {slow strum} [G] h.:Dr | h.:-`),flute:B("<mp> q:E5 q:D5 q:C5 | q:A4 q:B4 q:C5 | h:B4 q:D5 | h.:G4/2~ | q:C5 q:D5 q:E5 | q:F#5 q:E5 q:D5 | h.:G5~ | h:= q:-"),fiddle:G("<p> h.:G4 | h.:F#4 | h.:G4 | h.:B3 | h.:E4 | h:F#4 q:A4 | h.:B4~ | h:= q:-"),bass:h("<mp> h.:C2 | h.:D2 | h.:G1 | h.:E1 | h.:C2 | h:D2 q:F#1 | h.:G1r | h.:-")}}];function K(){return k({title:"Willow Ferry",subtitle:"Folk waltz in G"},{fifths:1},y,N)}export{K as buildFolk};
