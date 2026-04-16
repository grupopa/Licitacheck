import{Ca as ai,D as Nn,Da as on,E as en,Ea as si,F as nn,I as J,K as it,N as ot,O as Qn,Q as Kn,X as Zn,Z as Y,_ as te,aa as Jn,b as kt,ba as Yn,ca as Xn,d as Jt,da as rt,fa as Dt,g as Dn,ga as w,h as Yt,ha as ge,i as Mn,ia as ei,ja as ti,k as ze,ka as re,l as Xt,la as ni,m as ut,n as Tt,na as Mt,o as Le,oa as Lt,pa as ii,ra as oi,s as Ln,sa as ri,ta as Ot,u as On,w as Fn,wa as Ie,ya as at}from"./chunk-R4T4IC64.js";import{a as Pt}from"./chunk-NTWJLD3G.js";import{$a as Me,$b as Ct,A as bn,Ab as Tn,Ad as St,Ba as ae,Ca as se,Cc as wt,Dc as It,E as gn,Ec as Bn,Fb as Xe,Fc as Pn,G as fn,Ga as s,Gb as Wt,H as _n,Ha as g,Hc as Zt,Ia as f,Ib as Qt,Ic as Vn,J as Pe,Ja as S,K as L,L as W,Lb as Ae,Lc as An,M as Q,Ma as ie,Mc as tn,Na as R,Nb as oe,Nc as Rn,O as m,Oa as z,Oc as zn,Pa as V,Pb as A,Qa as F,Qb as Kt,Qd as Wn,R as h,Rd as Et,S as b,Sd as Bt,T as D,U as gt,V as yn,Va as M,W as O,Wb as _,Xa as l,Xb as H,Ya as De,Z as dt,Za as Ce,_a as ue,_b as et,a as Se,ab as C,ac as de,b as dn,ba as T,bb as x,bc as Re,cc as pe,da as ft,db as xn,eb as qt,ed as Hn,f as Ee,fa as Gt,fb as Ve,fc as Sn,g as pn,ga as vn,gb as yt,gc as j,gd as $n,h as Be,hd as Un,i as Fe,ib as xe,ic as we,id as jn,j as un,ja as c,jb as u,jd as me,kb as le,kd as P,lb as he,ld as Gn,m as Je,mb as vt,na as Ne,nd as tt,od as ee,p as mn,pa as B,q as ht,qa as K,qb as wn,ra as _t,rb as In,sa as Cn,sb as kn,sc as xt,ta as Z,ua as E,v as hn,va as p,wb as G,x as ct,xb as pt,xc as En,y as bt,ya as v,yb as ce,yd as qn,zb as Ye,zd as nt}from"./chunk-M4OXU3MM.js";var nc=()=>{let t=m(xt),o=m(St),e=m(It);return o.getEnumDisputaCarregado()?Je(null):t.get(`${nt.obterUrlBase()}${tt.disputaEndpoint}/v1/enums`).pipe(ht(i=>(o.setEnums(i),o.loadEnumsDisputa(),i)),bt(i=>(console.error("Erro ao carregar enums da disputa:",i),Je(new wt(e.parseUrl("/acesso-nao-autorizado"))))))};var bc=()=>{let t=m(xt),o=m(St),e=m(Bt),i=m(It);return o.getEnumFaseExternaCarregado()?Je(null):t.get(`${nt.obterUrlBase()}${tt.faseExternaEndpoint}/v1/enums`).pipe(ht(n=>(o.setEnums(n),o.loadEnumsFaseExterna(),e.fecharModaisAbertos(),n)),bt(n=>(console.error("N\xE3o foi poss\xEDvel obter enums da fase externa:",n),Je(new wt(i.parseUrl("/acesso-nao-autorizado"))))))};var He=class He{constructor(){this.data=new Map}get(o){return this.data.get(o)}reset(){this.data.clear()}populate(o){this.reset(),this.percorrerSnapshot(o.state.root.firstChild)}percorrerSnapshot(o){this.percorrerChilds(o),this.percorrerData(o)}percorrerChilds(o){o.children.forEach(e=>{this.percorrerSnapshot(e)})}percorrerData(o){let e;for(e in o.data)o.data.hasOwnProperty(e)&&this.data.set(e,o.data[e])}};He.\u0275fac=function(e){return new(e||He)},He.\u0275prov=L({token:He,factory:He.\u0275fac,providedIn:"root"});var Ft=He;function li(t){return Object.prototype.toString.call(t).slice(8,-1)}function lo(t){return li(t)==="Undefined"}function co(t){return li(t)==="Null"}var _c=po(co,lo);function po(t,o,e,i,n){return function(r){return t(r)||o(r)||!!e&&e(r)||!!i&&i(r)||!!n&&n(r)}}var $e=class $e{constructor(){this.isBlocked=!1}bloquear(){setTimeout(()=>{this.isBlocked=!0},0)}desbloquear(){setTimeout(()=>{this.isBlocked=!1},0)}desbloquearTodos(){this.desbloquear()}};$e.\u0275fac=function(e){return new(e||$e)},$e.\u0275prov=L({token:$e,factory:$e.\u0275fac,providedIn:"root"});var ci=$e;var Ue=class Ue{constructor(){this.notificationService=m(Et);this.isCaptchaAtivo=!1;this.isConfiguracoesCarregadas=!1;this.captchaAtual="";this.RECAPTCHA="recaptcha";this.HCAPTCHA="hcaptcha";this.aguardaInicializacaoCaptcha=new un;this.idRecaptcha="id-recaptcha";this.idHcaptcha="id-hcaptcha";this.loadRecaptcha=()=>{if(ee.isNullOrUndefined(document.getElementById(this.idRecaptcha))){let o=document.createElement("div");o.id=this.idRecaptcha,document.body.appendChild(o),this.widgetId=grecaptcha.render(this.idRecaptcha,{sitekey:this.properties.recaptchaSiteKey,size:"invisible"}),this.avisarFinalizacaoInicializacaoCaptcha()}};this.loadHCaptcha=()=>{if(ee.isNullOrUndefined(document.getElementById(this.idHcaptcha))){let o=document.createElement("div");o.id=this.idHcaptcha,document.body.appendChild(o),this.widgetId=hcaptcha.render(this.idHcaptcha,{sitekey:this.properties.hcaptchaSiteKey,size:"invisible"}),this.avisarFinalizacaoInicializacaoCaptcha()}}}avisarFinalizacaoInicializacaoCaptcha(){this.aguardaInicializacaoCaptcha.next(!0),this.aguardaInicializacaoCaptcha.complete(),this.isConfiguracoesCarregadas=!0}setarConfiguracoesIniciais(o,e){!this.isConfiguracoesCarregadas&&!o.captchaErro&&(this.properties=o,e==="F"||ee.isNullOrUndefined(e)?(o.recaptchaHabilitado&&!o.hcaptchaHabilitado?(this.captchaAtual=this.RECAPTCHA,this.isCaptchaAtivo=!0):o.hcaptchaHabilitado&&!o.recaptchaHabilitado&&(this.captchaAtual=this.HCAPTCHA,this.isCaptchaAtivo=!0),this.verificarInicializarCaptcha()):e==="G"&&(this.captchaAtual="",this.isCaptchaAtivo=!1))}isRecaptchaOuHcaptchaOk(){return this.isCaptchaAtivo===!1||this.isCaptchaAtivo===!0&&[this.RECAPTCHA,this.HCAPTCHA].indexOf(this.captchaAtual)>-1}verificarInicializarCaptcha(){if(this.isCaptchaAtivo){if(this.captchaAtual===this.RECAPTCHA){window.onloadRecaptcha=this.loadRecaptcha;let o=document.createElement("script");o.src="https://www.google.com/recaptcha/api.js?hl=pt-BR&render=explicit&onload=onloadRecaptcha",o.type="text/javascript",o.defer=!0,o.async=!0,document.head.appendChild(o)}else if(this.captchaAtual===this.HCAPTCHA){window.onloadHCaptcha=this.loadHCaptcha;let o=document.createElement("script");o.src="https://hcaptcha.com/1/api.js?hl=pt-BR&recaptchacompat=off&render=explicit&onload=onloadHCaptcha",o.type="text/javascript",o.defer=!0,o.async=!0,document.head.appendChild(o)}}}captchaExecute(){return Ee(this,null,function*(){return this.isCaptchaAtivo&&(yield this.aguardaInicializacaoCaptcha.toPromise()),new Promise(o=>setTimeout(()=>{this.isCaptchaAtivo?this.captchaAtual===this.RECAPTCHA?ee.isNullOrUndefined(grecaptcha)?o(null):grecaptcha.execute(this.widgetId).then(e=>{o(e)}).catch(()=>{this.notificationService.showError(Pt.VALIDACAO_CAPTCHA_INDISPONIVEL)}):this.captchaAtual===this.HCAPTCHA?ee.isNullOrUndefined(hcaptcha)?o(null):(nt.isLocal()&&(this.notificationService.showError(Pt.VALIDACAO_HCAPTCHA_INVALIDA_LOCALHOST),o(null)),hcaptcha.execute({async:!0}).then(e=>{!ee.isNullOrUndefined(e)&&!ee.isNullOrUndefined(e.response)?o(e.response):o(null)}).catch(()=>{this.notificationService.showError(Pt.VALIDACAO_CAPTCHA_INDISPONIVEL)})):o(null):o(null)},200))})}};Ue.\u0275fac=function(e){return new(e||Ue)},Ue.\u0275prov=L({token:Ue,factory:Ue.\u0275fac,providedIn:"root"});var di=Ue;var pi=`
    .p-badge {
        display: inline-flex;
        border-radius: dt('badge.border.radius');
        align-items: center;
        justify-content: center;
        padding: dt('badge.padding');
        background: dt('badge.primary.background');
        color: dt('badge.primary.color');
        font-size: dt('badge.font.size');
        font-weight: dt('badge.font.weight');
        min-width: dt('badge.min.width');
        height: dt('badge.height');
    }

    .p-badge-dot {
        width: dt('badge.dot.size');
        min-width: dt('badge.dot.size');
        height: dt('badge.dot.size');
        border-radius: 50%;
        padding: 0;
    }

    .p-badge-circle {
        padding: 0;
        border-radius: 50%;
    }

    .p-badge-secondary {
        background: dt('badge.secondary.background');
        color: dt('badge.secondary.color');
    }

    .p-badge-success {
        background: dt('badge.success.background');
        color: dt('badge.success.color');
    }

    .p-badge-info {
        background: dt('badge.info.background');
        color: dt('badge.info.color');
    }

    .p-badge-warn {
        background: dt('badge.warn.background');
        color: dt('badge.warn.color');
    }

    .p-badge-danger {
        background: dt('badge.danger.background');
        color: dt('badge.danger.color');
    }

    .p-badge-contrast {
        background: dt('badge.contrast.background');
        color: dt('badge.contrast.color');
    }

    .p-badge-sm {
        font-size: dt('badge.sm.font.size');
        min-width: dt('badge.sm.min.width');
        height: dt('badge.sm.height');
    }

    .p-badge-lg {
        font-size: dt('badge.lg.font.size');
        min-width: dt('badge.lg.min.width');
        height: dt('badge.lg.height');
    }

    .p-badge-xl {
        font-size: dt('badge.xl.font.size');
        min-width: dt('badge.xl.min.width');
        height: dt('badge.xl.height');
    }
`;var ho=`
    ${pi}

    /* For PrimeNG (directive)*/
    .p-overlay-badge {
        position: relative;
    }

    .p-overlay-badge > .p-badge {
        position: absolute;
        top: 0;
        inset-inline-end: 0;
        transform: translate(50%, -50%);
        transform-origin: 100% 0;
        margin: 0;
    }
`,bo={root:({instance:t})=>{let o=typeof t.value=="function"?t.value():t.value,e=typeof t.size=="function"?t.size():t.size,i=typeof t.badgeSize=="function"?t.badgeSize():t.badgeSize,n=typeof t.severity=="function"?t.severity():t.severity;return["p-badge p-component",{"p-badge-circle":An(o)&&String(o).length===1,"p-badge-dot":Vn(o),"p-badge-sm":e==="small"||i==="small","p-badge-lg":e==="large"||i==="large","p-badge-xl":e==="xlarge"||i==="xlarge","p-badge-info":n==="info","p-badge-success":n==="success","p-badge-warn":n==="warn","p-badge-danger":n==="danger","p-badge-secondary":n==="secondary","p-badge-contrast":n==="contrast"}]}},ui=(()=>{class t extends J{name="badge";style=ho;classes=bo;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var mi=new Q("BADGE_INSTANCE");var je=(()=>{class t extends te{componentName="Badge";$pcBadge=m(mi,{optional:!0,skipSelf:!0})??void 0;bindDirectiveInstance=m(w,{self:!0});onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}styleClass=A();badgeSize=A();size=A();severity=A();value=A();badgeDisabled=A(!1,{transform:_});_componentStyle=m(ui);get dataP(){return this.cn({circle:this.value()!=null&&String(this.value()).length===1,empty:this.value()==null,disabled:this.badgeDisabled(),[this.severity()]:this.severity(),[this.size()]:this.size()})}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-badge"]],hostVars:5,hostBindings:function(i,n){i&2&&(v("data-p",n.dataP),u(n.cn(n.cx("root"),n.styleClass())),yt("display",n.badgeDisabled()?"none":null))},inputs:{styleClass:[1,"styleClass"],badgeSize:[1,"badgeSize"],size:[1,"size"],severity:[1,"severity"],value:[1,"value"],badgeDisabled:[1,"badgeDisabled"]},features:[G([ui,{provide:mi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:1,vars:1,template:function(i,n){i&1&&le(0),i&2&&he(n.value())},dependencies:[j,P,ge],encapsulation:2,changeDetection:0})}return t})(),Ge=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[je,P,P]})}return t})();var go=["data-p-icon","angle-double-left"],hi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-double-left"]],features:[E],attrs:go,decls:1,vars:0,consts:[["fill-rule","evenodd","clip-rule","evenodd","d","M5.71602 11.164C5.80782 11.2021 5.9063 11.2215 6.00569 11.221C6.20216 11.2301 6.39427 11.1612 6.54025 11.0294C6.68191 10.8875 6.76148 10.6953 6.76148 10.4948C6.76148 10.2943 6.68191 10.1021 6.54025 9.96024L3.51441 6.9344L6.54025 3.90855C6.624 3.76126 6.65587 3.59011 6.63076 3.42254C6.60564 3.25498 6.525 3.10069 6.40175 2.98442C6.2785 2.86815 6.11978 2.79662 5.95104 2.7813C5.78229 2.76598 5.61329 2.80776 5.47112 2.89994L1.97123 6.39983C1.82957 6.54167 1.75 6.73393 1.75 6.9344C1.75 7.13486 1.82957 7.32712 1.97123 7.46896L5.47112 10.9991C5.54096 11.0698 5.62422 11.1259 5.71602 11.164ZM11.0488 10.9689C11.1775 11.1156 11.3585 11.2061 11.5531 11.221C11.7477 11.2061 11.9288 11.1156 12.0574 10.9689C12.1815 10.8302 12.25 10.6506 12.25 10.4645C12.25 10.2785 12.1815 10.0989 12.0574 9.96024L9.03158 6.93439L12.0574 3.90855C12.1248 3.76739 12.1468 3.60881 12.1204 3.45463C12.0939 3.30045 12.0203 3.15826 11.9097 3.04765C11.7991 2.93703 11.6569 2.86343 11.5027 2.83698C11.3486 2.81053 11.19 2.83252 11.0488 2.89994L7.51865 6.36957C7.37699 6.51141 7.29742 6.70367 7.29742 6.90414C7.29742 7.1046 7.37699 7.29686 7.51865 7.4387L11.0488 10.9689Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var fo=["data-p-icon","angle-double-right"],bi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-double-right"]],features:[E],attrs:fo,decls:1,vars:0,consts:[["fill-rule","evenodd","clip-rule","evenodd","d","M7.68757 11.1451C7.7791 11.1831 7.8773 11.2024 7.9764 11.2019C8.07769 11.1985 8.17721 11.1745 8.26886 11.1312C8.36052 11.088 8.44238 11.0265 8.50943 10.9505L12.0294 7.49085C12.1707 7.34942 12.25 7.15771 12.25 6.95782C12.25 6.75794 12.1707 6.56622 12.0294 6.42479L8.50943 2.90479C8.37014 2.82159 8.20774 2.78551 8.04633 2.80192C7.88491 2.81833 7.73309 2.88635 7.6134 2.99588C7.4937 3.10541 7.41252 3.25061 7.38189 3.40994C7.35126 3.56927 7.37282 3.73423 7.44337 3.88033L10.4605 6.89748L7.44337 9.91463C7.30212 10.0561 7.22278 10.2478 7.22278 10.4477C7.22278 10.6475 7.30212 10.8393 7.44337 10.9807C7.51301 11.0512 7.59603 11.1071 7.68757 11.1451ZM1.94207 10.9505C2.07037 11.0968 2.25089 11.1871 2.44493 11.2019C2.63898 11.1871 2.81949 11.0968 2.94779 10.9505L6.46779 7.49085C6.60905 7.34942 6.68839 7.15771 6.68839 6.95782C6.68839 6.75793 6.60905 6.56622 6.46779 6.42479L2.94779 2.90479C2.80704 2.83757 2.6489 2.81563 2.49517 2.84201C2.34143 2.86839 2.19965 2.94178 2.08936 3.05207C1.97906 3.16237 1.90567 3.30415 1.8793 3.45788C1.85292 3.61162 1.87485 3.76975 1.94207 3.9105L4.95922 6.92765L1.94207 9.9448C1.81838 10.0831 1.75 10.2621 1.75 10.4477C1.75 10.6332 1.81838 10.8122 1.94207 10.9505Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var _o=["data-p-icon","angle-down"],gi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-down"]],features:[E],attrs:_o,decls:1,vars:0,consts:[["d","M3.58659 4.5007C3.68513 4.50023 3.78277 4.51945 3.87379 4.55723C3.9648 4.59501 4.04735 4.65058 4.11659 4.7207L7.11659 7.7207L10.1166 4.7207C10.2619 4.65055 10.4259 4.62911 10.5843 4.65956C10.7427 4.69002 10.8871 4.77074 10.996 4.88976C11.1049 5.00877 11.1726 5.15973 11.1889 5.32022C11.2052 5.48072 11.1693 5.6422 11.0866 5.7807L7.58659 9.2807C7.44597 9.42115 7.25534 9.50004 7.05659 9.50004C6.85784 9.50004 6.66722 9.42115 6.52659 9.2807L3.02659 5.7807C2.88614 5.64007 2.80725 5.44945 2.80725 5.2507C2.80725 5.05195 2.88614 4.86132 3.02659 4.7207C3.09932 4.64685 3.18675 4.58911 3.28322 4.55121C3.37969 4.51331 3.48305 4.4961 3.58659 4.5007Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var yo=["data-p-icon","angle-left"],fi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-left"]],features:[E],attrs:yo,decls:1,vars:0,consts:[["d","M8.75 11.185C8.65146 11.1854 8.55381 11.1662 8.4628 11.1284C8.37179 11.0906 8.28924 11.0351 8.22 10.965L4.72 7.46496C4.57955 7.32433 4.50066 7.13371 4.50066 6.93496C4.50066 6.73621 4.57955 6.54558 4.72 6.40496L8.22 2.93496C8.36095 2.84357 8.52851 2.80215 8.69582 2.81733C8.86312 2.83252 9.02048 2.90344 9.14268 3.01872C9.26487 3.134 9.34483 3.28696 9.36973 3.4531C9.39463 3.61924 9.36303 3.78892 9.28 3.93496L6.28 6.93496L9.28 9.93496C9.42045 10.0756 9.49934 10.2662 9.49934 10.465C9.49934 10.6637 9.42045 10.8543 9.28 10.995C9.13526 11.1257 8.9448 11.1939 8.75 11.185Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var vo=["data-p-icon","angle-right"],_i=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-right"]],features:[E],attrs:vo,decls:1,vars:0,consts:[["d","M5.25 11.1728C5.14929 11.1694 5.05033 11.1455 4.9592 11.1025C4.86806 11.0595 4.78666 10.9984 4.72 10.9228C4.57955 10.7822 4.50066 10.5916 4.50066 10.3928C4.50066 10.1941 4.57955 10.0035 4.72 9.86283L7.72 6.86283L4.72 3.86283C4.66067 3.71882 4.64765 3.55991 4.68275 3.40816C4.71785 3.25642 4.79932 3.11936 4.91585 3.01602C5.03238 2.91268 5.17819 2.84819 5.33305 2.83149C5.4879 2.81479 5.64411 2.84671 5.78 2.92283L9.28 6.42283C9.42045 6.56346 9.49934 6.75408 9.49934 6.95283C9.49934 7.15158 9.42045 7.34221 9.28 7.48283L5.78 10.9228C5.71333 10.9984 5.63193 11.0595 5.5408 11.1025C5.44966 11.1455 5.35071 11.1694 5.25 11.1728Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var Co=["data-p-icon","angle-up"],yi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","angle-up"]],features:[E],attrs:Co,decls:1,vars:0,consts:[["d","M10.4134 9.49931C10.3148 9.49977 10.2172 9.48055 10.1262 9.44278C10.0352 9.405 9.95263 9.34942 9.88338 9.27931L6.88338 6.27931L3.88338 9.27931C3.73811 9.34946 3.57409 9.3709 3.41567 9.34044C3.25724 9.30999 3.11286 9.22926 3.00395 9.11025C2.89504 8.99124 2.82741 8.84028 2.8111 8.67978C2.79478 8.51928 2.83065 8.35781 2.91338 8.21931L6.41338 4.71931C6.55401 4.57886 6.74463 4.49997 6.94338 4.49997C7.14213 4.49997 7.33276 4.57886 7.47338 4.71931L10.9734 8.21931C11.1138 8.35994 11.1927 8.55056 11.1927 8.74931C11.1927 8.94806 11.1138 9.13868 10.9734 9.27931C10.9007 9.35315 10.8132 9.41089 10.7168 9.44879C10.6203 9.48669 10.5169 9.5039 10.4134 9.49931Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var xo=["data-p-icon","chevron-up"],sd=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","chevron-up"]],features:[E],attrs:xo,decls:1,vars:0,consts:[["d","M12.2097 10.4113C12.1057 10.4118 12.0027 10.3915 11.9067 10.3516C11.8107 10.3118 11.7237 10.2532 11.6506 10.1792L6.93602 5.46461L2.22139 10.1476C2.07272 10.244 1.89599 10.2877 1.71953 10.2717C1.54307 10.2556 1.3771 10.1808 1.24822 10.0593C1.11933 9.93766 1.035 9.77633 1.00874 9.6011C0.982477 9.42587 1.0158 9.2469 1.10338 9.09287L6.37701 3.81923C6.52533 3.6711 6.72639 3.58789 6.93602 3.58789C7.14565 3.58789 7.3467 3.6711 7.49502 3.81923L12.7687 9.09287C12.9168 9.24119 13 9.44225 13 9.65187C13 9.8615 12.9168 10.0626 12.7687 10.2109C12.616 10.3487 12.4151 10.4207 12.2097 10.4113Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var wo=["data-p-icon","minus"],vi=(()=>{class t extends re{static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["","data-p-icon","minus"]],features:[E],attrs:wo,decls:1,vars:0,consts:[["d","M13.2222 7.77778H0.777778C0.571498 7.77778 0.373667 7.69584 0.227806 7.54998C0.0819442 7.40412 0 7.20629 0 7.00001C0 6.79373 0.0819442 6.5959 0.227806 6.45003C0.373667 6.30417 0.571498 6.22223 0.777778 6.22223H13.2222C13.4285 6.22223 13.6263 6.30417 13.7722 6.45003C13.9181 6.5959 14 6.79373 14 7.00001C14 7.20629 13.9181 7.40412 13.7722 7.54998C13.6263 7.69584 13.4285 7.77778 13.2222 7.77778Z","fill","currentColor"]],template:function(i,n){i&1&&(D(),ie(0,"path",0))},encapsulation:2})}return t})();var Ci=`
    .p-inputnumber {
        display: inline-flex;
        position: relative;
    }

    .p-inputnumber-button {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        cursor: pointer;
        background: dt('inputnumber.button.background');
        color: dt('inputnumber.button.color');
        width: dt('inputnumber.button.width');
        transition:
            background dt('inputnumber.transition.duration'),
            color dt('inputnumber.transition.duration'),
            border-color dt('inputnumber.transition.duration'),
            outline-color dt('inputnumber.transition.duration');
    }

    .p-inputnumber-button:disabled {
        cursor: auto;
    }

    .p-inputnumber-button:not(:disabled):hover {
        background: dt('inputnumber.button.hover.background');
        color: dt('inputnumber.button.hover.color');
    }

    .p-inputnumber-button:not(:disabled):active {
        background: dt('inputnumber.button.active.background');
        color: dt('inputnumber.button.active.color');
    }

    .p-inputnumber-stacked .p-inputnumber-button {
        position: relative;
        flex: 1 1 auto;
        border: 0 none;
    }

    .p-inputnumber-stacked .p-inputnumber-button-group {
        display: flex;
        flex-direction: column;
        position: absolute;
        inset-block-start: 1px;
        inset-inline-end: 1px;
        height: calc(100% - 2px);
        z-index: 1;
    }

    .p-inputnumber-stacked .p-inputnumber-increment-button {
        padding: 0;
        border-start-end-radius: calc(dt('inputnumber.button.border.radius') - 1px);
    }

    .p-inputnumber-stacked .p-inputnumber-decrement-button {
        padding: 0;
        border-end-end-radius: calc(dt('inputnumber.button.border.radius') - 1px);
    }

    .p-inputnumber-stacked .p-inputnumber-input {
        padding-inline-end: calc(dt('inputnumber.button.width') + dt('form.field.padding.x'));
    }

    .p-inputnumber-horizontal .p-inputnumber-button {
        border: 1px solid dt('inputnumber.button.border.color');
    }

    .p-inputnumber-horizontal .p-inputnumber-button:hover {
        border-color: dt('inputnumber.button.hover.border.color');
    }

    .p-inputnumber-horizontal .p-inputnumber-button:active {
        border-color: dt('inputnumber.button.active.border.color');
    }

    .p-inputnumber-horizontal .p-inputnumber-increment-button {
        order: 3;
        border-start-end-radius: dt('inputnumber.button.border.radius');
        border-end-end-radius: dt('inputnumber.button.border.radius');
        border-inline-start: 0 none;
    }

    .p-inputnumber-horizontal .p-inputnumber-input {
        order: 2;
        border-radius: 0;
    }

    .p-inputnumber-horizontal .p-inputnumber-decrement-button {
        order: 1;
        border-start-start-radius: dt('inputnumber.button.border.radius');
        border-end-start-radius: dt('inputnumber.button.border.radius');
        border-inline-end: 0 none;
    }

    .p-floatlabel:has(.p-inputnumber-horizontal) label {
        margin-inline-start: dt('inputnumber.button.width');
    }

    .p-inputnumber-vertical {
        flex-direction: column;
    }

    .p-inputnumber-vertical .p-inputnumber-button {
        border: 1px solid dt('inputnumber.button.border.color');
        padding: dt('inputnumber.button.vertical.padding');
    }

    .p-inputnumber-vertical .p-inputnumber-button:hover {
        border-color: dt('inputnumber.button.hover.border.color');
    }

    .p-inputnumber-vertical .p-inputnumber-button:active {
        border-color: dt('inputnumber.button.active.border.color');
    }

    .p-inputnumber-vertical .p-inputnumber-increment-button {
        order: 1;
        border-start-start-radius: dt('inputnumber.button.border.radius');
        border-start-end-radius: dt('inputnumber.button.border.radius');
        width: 100%;
        border-block-end: 0 none;
    }

    .p-inputnumber-vertical .p-inputnumber-input {
        order: 2;
        border-radius: 0;
        text-align: center;
    }

    .p-inputnumber-vertical .p-inputnumber-decrement-button {
        order: 3;
        border-end-start-radius: dt('inputnumber.button.border.radius');
        border-end-end-radius: dt('inputnumber.button.border.radius');
        width: 100%;
        border-block-start: 0 none;
    }

    .p-inputnumber-input {
        flex: 1 1 auto;
    }

    .p-inputnumber-fluid {
        width: 100%;
    }

    .p-inputnumber-fluid .p-inputnumber-input {
        width: 1%;
    }

    .p-inputnumber-fluid.p-inputnumber-vertical .p-inputnumber-input {
        width: 100%;
    }

    .p-inputnumber:has(.p-inputtext-sm) .p-inputnumber-button .p-icon {
        font-size: dt('form.field.sm.font.size');
        width: dt('form.field.sm.font.size');
        height: dt('form.field.sm.font.size');
    }

    .p-inputnumber:has(.p-inputtext-lg) .p-inputnumber-button .p-icon {
        font-size: dt('form.field.lg.font.size');
        width: dt('form.field.lg.font.size');
        height: dt('form.field.lg.font.size');
    }

    .p-inputnumber-clear-icon {
        position: absolute;
        top: 50%;
        margin-top: -0.5rem;
        cursor: pointer;
        inset-inline-end: dt('form.field.padding.x');
        color: dt('form.field.icon.color');
    }

    .p-inputnumber:has(.p-inputnumber-clear-icon) .p-inputnumber-input {
        padding-inline-end: calc((dt('form.field.padding.x') * 2) + dt('icon.size'));
    }

    .p-inputnumber-stacked .p-inputnumber-clear-icon {
        inset-inline-end: calc(dt('inputnumber.button.width') + dt('form.field.padding.x'));
    }

    .p-inputnumber-stacked:has(.p-inputnumber-clear-icon) .p-inputnumber-input {
        padding-inline-end: calc(dt('inputnumber.button.width') + (dt('form.field.padding.x') * 2) + dt('icon.size'));
    }

    .p-inputnumber-horizontal .p-inputnumber-clear-icon {
        inset-inline-end: calc(dt('inputnumber.button.width') + dt('form.field.padding.x'));
    }
`;var Io=["clearicon"],ko=["incrementbuttonicon"],To=["decrementbuttonicon"],So=["input"];function Eo(t,o){if(t&1){let e=F();D(),g(0,"svg",7),M("click",function(){h(e);let n=l(2);return b(n.clear())}),f()}if(t&2){let e=l(2);u(e.cx("clearIcon")),s("pBind",e.ptm("clearIcon"))}}function Bo(t,o){}function Po(t,o){t&1&&p(0,Bo,0,0,"ng-template")}function Do(t,o){if(t&1){let e=F();g(0,"span",8),M("click",function(){h(e);let n=l(2);return b(n.clear())}),p(1,Po,1,0,null,9),f()}if(t&2){let e=l(2);u(e.cx("clearIcon")),s("pBind",e.ptm("clearIcon")),c(),s("ngTemplateOutlet",e.clearIconTemplate||e._clearIconTemplate)}}function Mo(t,o){if(t&1&&(R(0),p(1,Eo,1,3,"svg",5)(2,Do,2,4,"span",6),z()),t&2){let e=l();c(),s("ngIf",!e.clearIconTemplate&&!e._clearIconTemplate),c(),s("ngIf",e.clearIconTemplate||e._clearIconTemplate)}}function Lo(t,o){if(t&1&&S(0,"span",13),t&2){let e=l(2);s("pBind",e.ptm("incrementButtonIcon"))("ngClass",e.incrementButtonIcon)}}function Oo(t,o){if(t&1&&(D(),S(0,"svg",15)),t&2){let e=l(3);s("pBind",e.ptm("incrementButtonIcon"))}}function Fo(t,o){}function No(t,o){t&1&&p(0,Fo,0,0,"ng-template")}function Vo(t,o){if(t&1&&(R(0),p(1,Oo,1,1,"svg",14)(2,No,1,0,null,9),z()),t&2){let e=l(2);c(),s("ngIf",!e.incrementButtonIconTemplate&&!e._incrementButtonIconTemplate),c(),s("ngTemplateOutlet",e.incrementButtonIconTemplate||e._incrementButtonIconTemplate)}}function Ao(t,o){if(t&1&&S(0,"span",13),t&2){let e=l(2);s("pBind",e.ptm("decrementButtonIcon"))("ngClass",e.decrementButtonIcon)}}function Ro(t,o){if(t&1&&(D(),S(0,"svg",17)),t&2){let e=l(3);s("pBind",e.ptm("decrementButtonIcon"))}}function zo(t,o){}function Ho(t,o){t&1&&p(0,zo,0,0,"ng-template")}function $o(t,o){if(t&1&&(R(0),p(1,Ro,1,1,"svg",16)(2,Ho,1,0,null,9),z()),t&2){let e=l(2);c(),s("ngIf",!e.decrementButtonIconTemplate&&!e._decrementButtonIconTemplate),c(),s("ngTemplateOutlet",e.decrementButtonIconTemplate||e._decrementButtonIconTemplate)}}function Uo(t,o){if(t&1){let e=F();g(0,"span",10)(1,"button",11),M("mousedown",function(n){h(e);let r=l();return b(r.onUpButtonMouseDown(n))})("mouseup",function(){h(e);let n=l();return b(n.onUpButtonMouseUp())})("mouseleave",function(){h(e);let n=l();return b(n.onUpButtonMouseLeave())})("keydown",function(n){h(e);let r=l();return b(r.onUpButtonKeyDown(n))})("keyup",function(){h(e);let n=l();return b(n.onUpButtonKeyUp())}),p(2,Lo,1,2,"span",12)(3,Vo,3,2,"ng-container",2),f(),g(4,"button",11),M("mousedown",function(n){h(e);let r=l();return b(r.onDownButtonMouseDown(n))})("mouseup",function(){h(e);let n=l();return b(n.onDownButtonMouseUp())})("mouseleave",function(){h(e);let n=l();return b(n.onDownButtonMouseLeave())})("keydown",function(n){h(e);let r=l();return b(r.onDownButtonKeyDown(n))})("keyup",function(){h(e);let n=l();return b(n.onDownButtonKeyUp())}),p(5,Ao,1,2,"span",12)(6,$o,3,2,"ng-container",2),f()()}if(t&2){let e=l();u(e.cx("buttonGroup")),s("pBind",e.ptm("buttonGroup")),v("data-p",e.dataP),c(),u(e.cn(e.cx("incrementButton"),e.incrementButtonClass)),s("pBind",e.ptm("incrementButton")),v("disabled",e.$disabled()?"":void 0)("aria-hidden",!0)("data-p",e.dataP),c(),s("ngIf",e.incrementButtonIcon),c(),s("ngIf",!e.incrementButtonIcon),c(),u(e.cn(e.cx("decrementButton"),e.decrementButtonClass)),s("pBind",e.ptm("decrementButton")),v("disabled",e.$disabled()?"":void 0)("aria-hidden",!0)("data-p",e.dataP),c(),s("ngIf",e.decrementButtonIcon),c(),s("ngIf",!e.decrementButtonIcon)}}function jo(t,o){if(t&1&&S(0,"span",13),t&2){let e=l(2);s("pBind",e.ptm("incrementButtonIcon"))("ngClass",e.incrementButtonIcon)}}function Go(t,o){if(t&1&&(D(),S(0,"svg",15)),t&2){let e=l(3);s("pBind",e.ptm("incrementButtonIcon"))}}function qo(t,o){}function Wo(t,o){t&1&&p(0,qo,0,0,"ng-template")}function Qo(t,o){if(t&1&&(R(0),p(1,Go,1,1,"svg",14)(2,Wo,1,0,null,9),z()),t&2){let e=l(2);c(),s("ngIf",!e.incrementButtonIconTemplate&&!e._incrementButtonIconTemplate),c(),s("ngTemplateOutlet",e.incrementButtonIconTemplate||e._incrementButtonIconTemplate)}}function Ko(t,o){if(t&1){let e=F();g(0,"button",11),M("mousedown",function(n){h(e);let r=l();return b(r.onUpButtonMouseDown(n))})("mouseup",function(){h(e);let n=l();return b(n.onUpButtonMouseUp())})("mouseleave",function(){h(e);let n=l();return b(n.onUpButtonMouseLeave())})("keydown",function(n){h(e);let r=l();return b(r.onUpButtonKeyDown(n))})("keyup",function(){h(e);let n=l();return b(n.onUpButtonKeyUp())}),p(1,jo,1,2,"span",12)(2,Qo,3,2,"ng-container",2),f()}if(t&2){let e=l();u(e.cn(e.cx("incrementButton"),e.incrementButtonClass)),s("pBind",e.ptm("incrementButton")),v("disabled",e.$disabled()?"":void 0)("aria-hidden",!0)("data-p",e.dataP),c(),s("ngIf",e.incrementButtonIcon),c(),s("ngIf",!e.incrementButtonIcon)}}function Zo(t,o){if(t&1&&S(0,"span",13),t&2){let e=l(2);s("pBind",e.ptm("decrementButtonIcon"))("ngClass",e.decrementButtonIcon)}}function Jo(t,o){if(t&1&&(D(),S(0,"svg",17)),t&2){let e=l(3);s("pBind",e.ptm("decrementButtonIcon"))}}function Yo(t,o){}function Xo(t,o){t&1&&p(0,Yo,0,0,"ng-template")}function er(t,o){if(t&1&&(R(0),p(1,Jo,1,1,"svg",16)(2,Xo,1,0,null,9),z()),t&2){let e=l(2);c(),s("ngIf",!e.decrementButtonIconTemplate&&!e._decrementButtonIconTemplate),c(),s("ngTemplateOutlet",e.decrementButtonIconTemplate||e._decrementButtonIconTemplate)}}function tr(t,o){if(t&1){let e=F();g(0,"button",11),M("mousedown",function(n){h(e);let r=l();return b(r.onDownButtonMouseDown(n))})("mouseup",function(){h(e);let n=l();return b(n.onDownButtonMouseUp())})("mouseleave",function(){h(e);let n=l();return b(n.onDownButtonMouseLeave())})("keydown",function(n){h(e);let r=l();return b(r.onDownButtonKeyDown(n))})("keyup",function(){h(e);let n=l();return b(n.onDownButtonKeyUp())}),p(1,Zo,1,2,"span",12)(2,er,3,2,"ng-container",2),f()}if(t&2){let e=l();u(e.cn(e.cx("decrementButton"),e.decrementButtonClass)),s("pBind",e.ptm("decrementButton")),v("disabled",e.$disabled()?"":void 0)("aria-hidden",!0)("data-p",e.dataP),c(),s("ngIf",e.decrementButtonIcon),c(),s("ngIf",!e.decrementButtonIcon)}}var nr=`
    ${Ci}

    /* For PrimeNG */
    p-inputNumber.ng-invalid.ng-dirty > .p-inputtext,
    p-input-number.ng-invalid.ng-dirty > .p-inputtext,
    p-inputnumber.ng-invalid.ng-dirty > .p-inputtext {
        border-color: dt('inputtext.invalid.border.color');
    }

    p-inputNumber.ng-invalid.ng-dirty > .p-inputtext:enabled:focus,
    p-input-number.ng-invalid.ng-dirty > .p-inputtext:enabled:focus,
    p-inputnumber.ng-invalid.ng-dirty > .p-inputtext:enabled:focus {
        border-color: dt('inputtext.focus.border.color');
    }

    p-inputNumber.ng-invalid.ng-dirty > .p-inputtext::placeholder,
    p-input-number.ng-invalid.ng-dirty > .p-inputtext::placeholder,
    p-inputnumber.ng-invalid.ng-dirty > .p-inputtext::placeholder {
        color: dt('inputtext.invalid.placeholder.color');
    }
`,ir={root:({instance:t})=>["p-inputnumber p-component p-inputwrapper",{"p-inputwrapper-filled":t.$filled()||t.allowEmpty===!1,"p-inputwrapper-focus":t.focused,"p-inputnumber-stacked":t.showButtons&&t.buttonLayout==="stacked","p-inputnumber-horizontal":t.showButtons&&t.buttonLayout==="horizontal","p-inputnumber-vertical":t.showButtons&&t.buttonLayout==="vertical","p-inputnumber-fluid":t.hasFluid,"p-invalid":t.invalid()}],pcInputText:"p-inputnumber-input",buttonGroup:"p-inputnumber-button-group",incrementButton:({instance:t})=>["p-inputnumber-button p-inputnumber-increment-button",{"p-disabled":t.showButtons&&t.max()!=null&&t.maxlength()}],decrementButton:({instance:t})=>["p-inputnumber-button p-inputnumber-decrement-button",{"p-disabled":t.showButtons&&t.min()!=null&&t.minlength()}],clearIcon:"p-inputnumber-clear-icon"},xi=(()=>{class t extends J{name="inputnumber";style=nr;classes=ir;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var wi=new Q("INPUTNUMBER_INSTANCE"),or={provide:it,useExisting:Pe(()=>Nt),multi:!0},Nt=(()=>{class t extends ti{injector;componentName="InputNumber";$pcInputNumber=m(wi,{optional:!0,skipSelf:!0})??void 0;_componentStyle=m(xi);bindDirectiveInstance=m(w,{self:!0});onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}showButtons=!1;format=!0;buttonLayout="stacked";inputId;styleClass;placeholder;tabindex;title;ariaLabelledBy;ariaDescribedBy;ariaLabel;ariaRequired;autocomplete;incrementButtonClass;decrementButtonClass;incrementButtonIcon;decrementButtonIcon;readonly;allowEmpty=!0;locale;localeMatcher;mode="decimal";currency;currencyDisplay;useGrouping=!0;minFractionDigits;maxFractionDigits;prefix;suffix;inputStyle;inputStyleClass;showClear=!1;autofocus;onInput=new O;onFocus=new O;onBlur=new O;onKeyDown=new O;onClear=new O;clearIconTemplate;incrementButtonIconTemplate;decrementButtonIconTemplate;templates;input;_clearIconTemplate;_incrementButtonIconTemplate;_decrementButtonIconTemplate;value;focused;initialized;groupChar="";prefixChar="";suffixChar="";isSpecialChar;timer;lastValue;_numeral;numberFormat;_decimal;_decimalChar="";_group;_minusSign;_currency;_prefix;_suffix;_index;ngControl=null;constructor(e){super(),this.injector=e}onChanges(e){["locale","localeMatcher","mode","currency","currencyDisplay","useGrouping","minFractionDigits","maxFractionDigits","prefix","suffix"].some(n=>!!e[n])&&this.updateConstructParser()}onInit(){this.ngControl=this.injector.get(ot,null,{optional:!0}),this.constructParser(),this.initialized=!0}onAfterContentInit(){this.templates.forEach(e=>{switch(e.getType()){case"clearicon":this._clearIconTemplate=e.template;break;case"incrementbuttonicon":this._incrementButtonIconTemplate=e.template;break;case"decrementbuttonicon":this._decrementButtonIconTemplate=e.template;break}})}getOptions(){let e=(a,d,y)=>{if(!(a==null||isNaN(a)||!isFinite(a)))return Math.max(d,Math.min(y,Math.floor(a)))},i=e(this.minFractionDigits,0,20),n=e(this.maxFractionDigits,0,100),r=i!=null&&n!=null&&i>n?n:i;return{localeMatcher:this.localeMatcher,style:this.mode,currency:this.currency,currencyDisplay:this.currencyDisplay,useGrouping:this.useGrouping,minimumFractionDigits:r,maximumFractionDigits:n}}constructParser(){let e=this.getOptions(),i=Object.fromEntries(Object.entries(e).filter(([a,d])=>d!==void 0));this.numberFormat=new Intl.NumberFormat(this.locale,i);let n=[...new Intl.NumberFormat(this.locale,{useGrouping:!1}).format(9876543210)].reverse(),r=new Map(n.map((a,d)=>[a,d]));this._numeral=new RegExp(`[${n.join("")}]`,"g"),this._group=this.getGroupingExpression(),this._minusSign=this.getMinusSignExpression(),this._currency=this.getCurrencyExpression(),this._decimal=this.getDecimalExpression(),this._decimalChar=this.getDecimalChar(),this._suffix=this.getSuffixExpression(),this._prefix=this.getPrefixExpression(),this._index=a=>r.get(a)}updateConstructParser(){this.initialized&&this.constructParser()}escapeRegExp(e){return e.replace(/[-[\]{}()*+?.,\\^$|#\s]/g,"\\$&")}getDecimalExpression(){let e=this.getDecimalChar();return new RegExp(`[${e}]`,"g")}getDecimalChar(){return new Intl.NumberFormat(this.locale,dn(Se({},this.getOptions()),{useGrouping:!1})).format(1.1).replace(this._currency,"").trim().replace(this._numeral,"")}getGroupingExpression(){let e=new Intl.NumberFormat(this.locale,{useGrouping:!0});return this.groupChar=e.format(1e6).trim().replace(this._numeral,"").charAt(0),new RegExp(`[${this.groupChar}]`,"g")}getMinusSignExpression(){let e=new Intl.NumberFormat(this.locale,{useGrouping:!1});return new RegExp(`[${e.format(-1).trim().replace(this._numeral,"")}]`,"g")}getCurrencyExpression(){if(this.currency){let e=new Intl.NumberFormat(this.locale,{style:"currency",currency:this.currency,currencyDisplay:this.currencyDisplay,minimumFractionDigits:0,maximumFractionDigits:0});return new RegExp(`[${e.format(1).replace(/\s/g,"").replace(this._numeral,"").replace(this._group,"")}]`,"g")}return new RegExp("[]","g")}getPrefixExpression(){if(this.prefix)this.prefixChar=this.prefix;else{let e=new Intl.NumberFormat(this.locale,{style:this.mode,currency:this.currency,currencyDisplay:this.currencyDisplay});this.prefixChar=e.format(1).split("1")[0]}return new RegExp(`${this.escapeRegExp(this.prefixChar||"")}`,"g")}getSuffixExpression(){if(this.suffix)this.suffixChar=this.suffix;else{let e=new Intl.NumberFormat(this.locale,{style:this.mode,currency:this.currency,currencyDisplay:this.currencyDisplay,minimumFractionDigits:0,maximumFractionDigits:0});this.suffixChar=e.format(1).split("1")[1]}return new RegExp(`${this.escapeRegExp(this.suffixChar||"")}`,"g")}formatValue(e){if(e!=null){if(e==="-")return e;if(this.format){let n=new Intl.NumberFormat(this.locale,this.getOptions()).format(e);return this.prefix&&e!=this.prefix&&(n=this.prefix+n),this.suffix&&e!=this.suffix&&(n=n+this.suffix),n}return e.toString()}return""}parseValue(e){let i=this._suffix?new RegExp(this._suffix,""):/(?:)/,n=this._prefix?new RegExp(this._prefix,""):/(?:)/,r=this._currency?new RegExp(this._currency,""):/(?:)/,a=e.replace(i,"").replace(n,"").trim().replace(/\s/g,"").replace(r,"").replace(this._group,"").replace(this._minusSign,"-").replace(this._decimal,".").replace(this._numeral,this._index);if(a){if(a==="-")return a;let d=+a;return isNaN(d)?null:d}return null}repeat(e,i,n){if(this.readonly)return;let r=i||500;this.clearTimer(),this.timer=setTimeout(()=>{this.repeat(e,40,n)},r),this.spin(e,n)}spin(e,i){let n=(this.step()??1)*i,r=this.parseValue(this.input?.nativeElement.value)||0,a=this.validateValue(r+n),d=this.maxlength();d&&d<this.formatValue(a).length||(this.updateInput(a,null,"spin",null),this.updateModel(e,a),this.handleOnInput(e,r,a))}clear(){this.value=null,this.onModelChange(this.value),this.onClear.emit()}onUpButtonMouseDown(e){if(e.button===2){this.clearTimer();return}this.$disabled()||(this.input?.nativeElement.focus(),this.repeat(e,null,1),e.preventDefault())}onUpButtonMouseUp(){this.$disabled()||this.clearTimer()}onUpButtonMouseLeave(){this.$disabled()||this.clearTimer()}onUpButtonKeyDown(e){(e.keyCode===32||e.keyCode===13)&&this.repeat(e,null,1)}onUpButtonKeyUp(){this.$disabled()||this.clearTimer()}onDownButtonMouseDown(e){if(e.button===2){this.clearTimer();return}this.$disabled()||(this.input?.nativeElement.focus(),this.repeat(e,null,-1),e.preventDefault())}onDownButtonMouseUp(){this.$disabled()||this.clearTimer()}onDownButtonMouseLeave(){this.$disabled()||this.clearTimer()}onDownButtonKeyUp(){this.$disabled()||this.clearTimer()}onDownButtonKeyDown(e){(e.keyCode===32||e.keyCode===13)&&this.repeat(e,null,-1)}onUserInput(e){this.readonly||(this.isSpecialChar&&(e.target.value=this.lastValue),this.isSpecialChar=!1)}onInputKeyDown(e){if(this.readonly)return;if(this.lastValue=e.target.value,e.shiftKey||e.altKey){this.isSpecialChar=!0;return}let i=e.target.selectionStart,n=e.target.selectionEnd,r=e.target.value,a=null;switch(e.altKey&&e.preventDefault(),e.key){case"ArrowUp":this.spin(e,1),e.preventDefault();break;case"ArrowDown":this.spin(e,-1),e.preventDefault();break;case"ArrowLeft":for(let d=i;d<=r.length;d++){let y=d===0?0:d-1;if(this.isNumeralChar(r.charAt(y))){this.input.nativeElement.setSelectionRange(d,d);break}}break;case"ArrowRight":for(let d=n;d>=0;d--)if(this.isNumeralChar(r.charAt(d))){this.input.nativeElement.setSelectionRange(d,d);break}break;case"Tab":case"Enter":a=this.validateValue(this.parseValue(this.input.nativeElement.value)),this.input.nativeElement.value=this.formatValue(a),this.input.nativeElement.setAttribute("aria-valuenow",a),this.updateModel(e,a);break;case"Backspace":{if(e.preventDefault(),i===n){if(i==1&&this.prefix||i==r.length&&this.suffix)break;let d=r.charAt(i-1),{decimalCharIndex:y,decimalCharIndexWithoutPrefix:I}=this.getDecimalCharIndexes(r);if(this.isNumeralChar(d)){let k=this.getDecimalLength(r);if(this._group.test(d))this._group.lastIndex=0,a=r.slice(0,i-2)+r.slice(i-1);else if(this._decimal.test(d))this._decimal.lastIndex=0,k?this.input?.nativeElement.setSelectionRange(i-1,i-1):a=r.slice(0,i-1)+r.slice(i);else if(y>0&&i>y){let N=this.isDecimalMode()&&(this.minFractionDigits||0)<k?"":"0";a=r.slice(0,i-1)+N+r.slice(i)}else I===1?(a=r.slice(0,i-1)+"0"+r.slice(i),a=this.parseValue(a)>0?a:""):a=r.slice(0,i-1)+r.slice(i)}else this.mode==="currency"&&this._currency&&d.search(this._currency)!=-1&&(a=r.slice(1));this.updateValue(e,a,null,"delete-single")}else a=this.deleteRange(r,i,n),this.updateValue(e,a,null,"delete-range");break}case"Delete":if(e.preventDefault(),i===n){if(i==0&&this.prefix||i==r.length-1&&this.suffix)break;let d=r.charAt(i),{decimalCharIndex:y,decimalCharIndexWithoutPrefix:I}=this.getDecimalCharIndexes(r);if(this.isNumeralChar(d)){let k=this.getDecimalLength(r);if(this._group.test(d))this._group.lastIndex=0,a=r.slice(0,i)+r.slice(i+2);else if(this._decimal.test(d))this._decimal.lastIndex=0,k?this.input?.nativeElement.setSelectionRange(i+1,i+1):a=r.slice(0,i)+r.slice(i+1);else if(y>0&&i>y){let N=this.isDecimalMode()&&(this.minFractionDigits||0)<k?"":"0";a=r.slice(0,i)+N+r.slice(i+1)}else I===1?(a=r.slice(0,i)+"0"+r.slice(i+1),a=this.parseValue(a)>0?a:""):a=r.slice(0,i)+r.slice(i+1)}this.updateValue(e,a,null,"delete-back-single")}else a=this.deleteRange(r,i,n),this.updateValue(e,a,null,"delete-range");break;case"Home":this.min()&&(this.updateModel(e,this.min()),e.preventDefault());break;case"End":this.max()&&(this.updateModel(e,this.max()),e.preventDefault());break;default:break}this.onKeyDown.emit(e)}onInputKeyPress(e){if(this.readonly)return;let i=e.which||e.keyCode,n=String.fromCharCode(i),r=this.isDecimalSign(n),a=this.isMinusSign(n);i!=13&&e.preventDefault(),!r&&e.code==="NumpadDecimal"&&(r=!0,n=this._decimalChar,i=n.charCodeAt(0));let{value:d,selectionStart:y,selectionEnd:I}=this.input.nativeElement,k=this.parseValue(d+n),N=k!=null?k.toString():"",be=d.substring(y,I),q=this.parseValue(be),ye=q!=null?q.toString():"";if(y!==I&&ye.length>0){this.insert(e,n,{isDecimalSign:r,isMinusSign:a});return}let _e=this.maxlength();_e&&N.length>_e||(48<=i&&i<=57||a||r)&&this.insert(e,n,{isDecimalSign:r,isMinusSign:a})}onPaste(e){if(!this.$disabled()&&!this.readonly){e.preventDefault();let i=(e.clipboardData||this.document.defaultView.clipboardData).getData("Text");if(this.inputId==="integeronly"&&/[^\d-]/.test(i))return;if(i){this.maxlength()&&(i=i.toString().substring(0,this.maxlength()));let n=this.parseValue(i);n!=null&&this.insert(e,n.toString())}}}allowMinusSign(){let e=this.min();return e==null||e<0}isMinusSign(e){return this._minusSign.test(e)||e==="-"?(this._minusSign.lastIndex=0,!0):!1}isDecimalSign(e){return this._decimal.test(e)?(this._decimal.lastIndex=0,!0):!1}isDecimalMode(){return this.mode==="decimal"}getDecimalCharIndexes(e){let i=e.search(this._decimal);this._decimal.lastIndex=0;let r=e.replace(this._prefix,"").trim().replace(/\s/g,"").replace(this._currency,"").search(this._decimal);return this._decimal.lastIndex=0,{decimalCharIndex:i,decimalCharIndexWithoutPrefix:r}}getCharIndexes(e){let i=e.search(this._decimal);this._decimal.lastIndex=0;let n=e.search(this._minusSign);this._minusSign.lastIndex=0;let r=e.search(this._suffix);this._suffix.lastIndex=0;let a=e.search(this._currency);return this._currency.lastIndex=0,{decimalCharIndex:i,minusCharIndex:n,suffixCharIndex:r,currencyCharIndex:a}}insert(e,i,n={isDecimalSign:!1,isMinusSign:!1}){let r=i.search(this._minusSign);if(this._minusSign.lastIndex=0,!this.allowMinusSign()&&r!==-1)return;let a=this.input?.nativeElement.selectionStart,d=this.input?.nativeElement.selectionEnd,y=this.input?.nativeElement.value.trim(),{decimalCharIndex:I,minusCharIndex:k,suffixCharIndex:N,currencyCharIndex:be}=this.getCharIndexes(y),q;if(n.isMinusSign)a===0&&(q=y,(k===-1||d!==0)&&(q=this.insertText(y,i,0,d)),this.updateValue(e,q,i,"insert"));else if(n.isDecimalSign)I>0&&a===I?this.updateValue(e,y,i,"insert"):I>a&&I<d?(q=this.insertText(y,i,a,d),this.updateValue(e,q,i,"insert")):I===-1&&this.maxFractionDigits&&(q=this.insertText(y,i,a,d),this.updateValue(e,q,i,"insert"));else{let ye=this.numberFormat.resolvedOptions().maximumFractionDigits,_e=a!==d?"range-insert":"insert";if(I>0&&a>I){if(a+i.length-(I+1)<=ye){let ve=be>=a?be-1:N>=a?N:y.length;q=y.slice(0,a)+i+y.slice(a+i.length,ve)+y.slice(ve),this.updateValue(e,q,i,_e)}}else q=this.insertText(y,i,a,d),this.updateValue(e,q,i,_e)}}insertText(e,i,n,r){if((i==="."?i:i.split(".")).length===2){let d=e.slice(n,r).search(this._decimal);return this._decimal.lastIndex=0,d>0?e.slice(0,n)+this.formatValue(i)+e.slice(r):e||this.formatValue(i)}else return r-n===e.length?this.formatValue(i):n===0?i+e.slice(r):r===e.length?e.slice(0,n)+i:e.slice(0,n)+i+e.slice(r)}deleteRange(e,i,n){let r;return n-i===e.length?r="":i===0?r=e.slice(n):n===e.length?r=e.slice(0,i):r=e.slice(0,i)+e.slice(n),r}initCursor(){let e=this.input?.nativeElement.selectionStart,i=this.input?.nativeElement.selectionEnd,n=this.input?.nativeElement.value,r=n.length,a=null,d=(this.prefixChar||"").length;n=n.replace(this._prefix,""),(e===i||e!==0||i<d)&&(e-=d);let y=n.charAt(e);if(this.isNumeralChar(y))return e+d;let I=e-1;for(;I>=0;)if(y=n.charAt(I),this.isNumeralChar(y)){a=I+d;break}else I--;if(a!==null)this.input?.nativeElement.setSelectionRange(a+1,a+1);else{for(I=e;I<r;)if(y=n.charAt(I),this.isNumeralChar(y)){a=I+d;break}else I++;a!==null&&this.input?.nativeElement.setSelectionRange(a,a)}return a||0}onInputClick(){let e=this.input?.nativeElement.value;!this.readonly&&e!==Fn()&&this.initCursor()}isNumeralChar(e){return e.length===1&&(this._numeral.test(e)||this._decimal.test(e)||this._group.test(e)||this._minusSign.test(e))?(this.resetRegex(),!0):!1}resetRegex(){this._numeral.lastIndex=0,this._decimal.lastIndex=0,this._group.lastIndex=0,this._minusSign.lastIndex=0}updateValue(e,i,n,r){let a=this.input?.nativeElement.value,d=null;i!=null&&(d=this.parseValue(i),d=!d&&!this.allowEmpty?0:d,this.updateInput(d,n,r,i),this.handleOnInput(e,a,d))}handleOnInput(e,i,n){this.isValueChanged(i,n)&&(this.input.nativeElement.value=this.formatValue(n),this.input?.nativeElement.setAttribute("aria-valuenow",n),this.updateModel(e,n),this.onInput.emit({originalEvent:e,value:n,formattedValue:i}))}isValueChanged(e,i){if(i===null&&e!==null)return!0;if(i!=null){let n=typeof e=="string"?this.parseValue(e):e;return i!==n}return!1}validateValue(e){if(e==="-"||e==null)return null;let i=this.min(),n=this.max();return i!=null&&e<i?this.min():n!=null&&e>n?n:e}updateInput(e,i,n,r){i=i||"";let a=this.input?.nativeElement.value,d=this.formatValue(e),y=a.length;if(d!==r&&(d=this.concatValues(d,r)),y===0){this.input.nativeElement.value=d,this.input.nativeElement.setSelectionRange(0,0);let k=this.initCursor()+i.length;this.input.nativeElement.setSelectionRange(k,k)}else{let I=this.input.nativeElement.selectionStart,k=this.input.nativeElement.selectionEnd,N=this.maxlength();if(N&&d.length>N&&(d=d.slice(0,N),I=Math.min(I,N),k=Math.min(k,N)),N&&N<d.length)return;this.input.nativeElement.value=d;let be=d.length;if(n==="range-insert"){let q=this.parseValue((a||"").slice(0,I)),_e=(q!==null?q.toString():"").split("").join(`(${this.groupChar})?`),ve=new RegExp(_e,"g");ve.test(d);let so=i.split("").join(`(${this.groupChar})?`),cn=new RegExp(so,"g");cn.test(d.slice(ve.lastIndex)),k=ve.lastIndex+cn.lastIndex,this.input.nativeElement.setSelectionRange(k,k)}else if(be===y)n==="insert"||n==="delete-back-single"?this.input.nativeElement.setSelectionRange(k+1,k+1):n==="delete-single"?this.input.nativeElement.setSelectionRange(k-1,k-1):(n==="delete-range"||n==="spin")&&this.input.nativeElement.setSelectionRange(k,k);else if(n==="delete-back-single"){let q=a.charAt(k-1),ye=a.charAt(k),_e=y-be,ve=this._group.test(ye);ve&&_e===1?k+=1:!ve&&this.isNumeralChar(q)&&(k+=-1*_e+1),this._group.lastIndex=0,this.input.nativeElement.setSelectionRange(k,k)}else if(a==="-"&&n==="insert"){this.input.nativeElement.setSelectionRange(0,0);let ye=this.initCursor()+i.length+1;this.input.nativeElement.setSelectionRange(ye,ye)}else k=k+(be-y),this.input.nativeElement.setSelectionRange(k,k)}this.input.nativeElement.setAttribute("aria-valuenow",e)}concatValues(e,i){if(e&&i){let n=i.search(this._decimal);return this._decimal.lastIndex=0,this.suffixChar?n!==-1?e.replace(this.suffixChar,"").split(this._decimal)[0]+i.replace(this.suffixChar,"").slice(n)+this.suffixChar:e:n!==-1?e.split(this._decimal)[0]+i.slice(n):e}return e}getDecimalLength(e){if(e){let i=e.split(this._decimal);if(i.length===2)return i[1].replace(this._suffix,"").trim().replace(/\s/g,"").replace(this._currency,"").length}return 0}onInputFocus(e){this.focused=!0,this.onFocus.emit(e)}onInputBlur(e){this.focused=!1;let i=this.validateValue(this.parseValue(this.input.nativeElement.value)),n=i?.toString();this.input.nativeElement.value=this.formatValue(n),this.input.nativeElement.setAttribute("aria-valuenow",n),this.updateModel(e,i),this.onModelTouched(),this.onBlur.emit(e)}formattedValue(){let e=!this.value&&!this.allowEmpty?0:this.value;return this.formatValue(e)}updateModel(e,i){let n=this.ngControl?.control?.updateOn==="blur";this.value!==i?(this.value=i,n&&this.focused||this.onModelChange(i)):n&&this.onModelChange(i)}writeControlValue(e,i){this.value=e&&Number(e),i(e),this.cd.markForCheck()}clearTimer(){this.timer&&clearInterval(this.timer)}get dataP(){return this.cn({invalid:this.invalid(),disabled:this.$disabled(),focus:this.focused,fluid:this.hasFluid,filled:this.$variant()==="filled",empty:!this.$filled(),[this.size()]:this.size(),[this.buttonLayout]:this.showButtons&&this.buttonLayout})}static \u0275fac=function(i){return new(i||t)(Ne(gt))};static \u0275cmp=B({type:t,selectors:[["p-inputNumber"],["p-inputnumber"],["p-input-number"]],contentQueries:function(i,n,r){if(i&1&&ue(r,Io,4)(r,ko,4)(r,To,4)(r,me,4),i&2){let a;C(a=x())&&(n.clearIconTemplate=a.first),C(a=x())&&(n.incrementButtonIconTemplate=a.first),C(a=x())&&(n.decrementButtonIconTemplate=a.first),C(a=x())&&(n.templates=a)}},viewQuery:function(i,n){if(i&1&&Me(So,5),i&2){let r;C(r=x())&&(n.input=r.first)}},hostVars:3,hostBindings:function(i,n){i&2&&(v("data-p",n.dataP),u(n.cn(n.cx("root"),n.styleClass)))},inputs:{showButtons:[2,"showButtons","showButtons",_],format:[2,"format","format",_],buttonLayout:"buttonLayout",inputId:"inputId",styleClass:"styleClass",placeholder:"placeholder",tabindex:[2,"tabindex","tabindex",H],title:"title",ariaLabelledBy:"ariaLabelledBy",ariaDescribedBy:"ariaDescribedBy",ariaLabel:"ariaLabel",ariaRequired:[2,"ariaRequired","ariaRequired",_],autocomplete:"autocomplete",incrementButtonClass:"incrementButtonClass",decrementButtonClass:"decrementButtonClass",incrementButtonIcon:"incrementButtonIcon",decrementButtonIcon:"decrementButtonIcon",readonly:[2,"readonly","readonly",_],allowEmpty:[2,"allowEmpty","allowEmpty",_],locale:"locale",localeMatcher:"localeMatcher",mode:"mode",currency:"currency",currencyDisplay:"currencyDisplay",useGrouping:[2,"useGrouping","useGrouping",_],minFractionDigits:[2,"minFractionDigits","minFractionDigits",e=>H(e,void 0)],maxFractionDigits:[2,"maxFractionDigits","maxFractionDigits",e=>H(e,void 0)],prefix:"prefix",suffix:"suffix",inputStyle:"inputStyle",inputStyleClass:"inputStyleClass",showClear:[2,"showClear","showClear",_],autofocus:[2,"autofocus","autofocus",_]},outputs:{onInput:"onInput",onFocus:"onFocus",onBlur:"onBlur",onKeyDown:"onKeyDown",onClear:"onClear"},features:[G([or,xi,{provide:wi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:6,vars:38,consts:[["input",""],["pInputText","","role","spinbutton","inputmode","decimal",3,"input","keydown","keypress","paste","click","focus","blur","value","ngStyle","variant","invalid","pSize","pt","unstyled","pAutoFocus","fluid"],[4,"ngIf"],[3,"pBind","class",4,"ngIf"],["type","button","tabindex","-1",3,"pBind","class","mousedown","mouseup","mouseleave","keydown","keyup",4,"ngIf"],["data-p-icon","times",3,"pBind","class","click",4,"ngIf"],[3,"pBind","class","click",4,"ngIf"],["data-p-icon","times",3,"click","pBind"],[3,"click","pBind"],[4,"ngTemplateOutlet"],[3,"pBind"],["type","button","tabindex","-1",3,"mousedown","mouseup","mouseleave","keydown","keyup","pBind"],[3,"pBind","ngClass",4,"ngIf"],[3,"pBind","ngClass"],["data-p-icon","angle-up",3,"pBind",4,"ngIf"],["data-p-icon","angle-up",3,"pBind"],["data-p-icon","angle-down",3,"pBind",4,"ngIf"],["data-p-icon","angle-down",3,"pBind"]],template:function(i,n){if(i&1){let r=F();g(0,"input",1,0),M("input",function(d){return h(r),b(n.onUserInput(d))})("keydown",function(d){return h(r),b(n.onInputKeyDown(d))})("keypress",function(d){return h(r),b(n.onInputKeyPress(d))})("paste",function(d){return h(r),b(n.onPaste(d))})("click",function(){return h(r),b(n.onInputClick())})("focus",function(d){return h(r),b(n.onInputFocus(d))})("blur",function(d){return h(r),b(n.onInputBlur(d))}),f(),p(2,Mo,3,2,"ng-container",2)(3,Uo,7,20,"span",3)(4,Ko,3,8,"button",4)(5,tr,3,8,"button",4)}i&2&&(u(n.cn(n.cx("pcInputText"),n.inputStyleClass)),s("value",n.formattedValue())("ngStyle",n.inputStyle)("variant",n.$variant())("invalid",n.invalid())("pSize",n.size())("pt",n.ptm("pcInputText"))("unstyled",n.unstyled())("pAutoFocus",n.autofocus)("fluid",n.hasFluid),v("id",n.inputId)("aria-valuemin",n.min())("aria-valuemax",n.max())("aria-valuenow",n.value)("placeholder",n.placeholder)("aria-label",n.ariaLabel)("aria-labelledby",n.ariaLabelledBy)("aria-describedby",n.ariaDescribedBy)("title",n.title)("size",n.inputSize())("name",n.name())("autocomplete",n.autocomplete)("maxlength",n.maxlength())("minlength",n.minlength())("tabindex",n.tabindex)("aria-required",n.ariaRequired)("min",n.min())("max",n.max())("step",n.step()??1)("required",n.required()?"":void 0)("readonly",n.readonly?"":void 0)("disabled",n.$disabled()?"":void 0)("data-p",n.dataP),c(2),s("ngIf",n.buttonLayout!="vertical"&&n.showClear&&n.value),c(),s("ngIf",n.showButtons&&n.buttonLayout==="stacked"),c(),s("ngIf",n.showButtons&&n.buttonLayout!=="stacked"),c(),s("ngIf",n.showButtons&&n.buttonLayout!=="stacked"))},dependencies:[j,et,de,pe,Re,ii,rt,Lt,yi,gi,P,ge,w],encapsulation:2,changeDetection:0})}return t})(),Fd=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[Nt,P,P]})}return t})();var Ii=`
    .p-paginator {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        background: dt('paginator.background');
        color: dt('paginator.color');
        padding: dt('paginator.padding');
        border-radius: dt('paginator.border.radius');
        gap: dt('paginator.gap');
    }

    .p-paginator-content {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: dt('paginator.gap');
    }

    .p-paginator-content-start {
        margin-inline-end: auto;
    }

    .p-paginator-content-end {
        margin-inline-start: auto;
    }

    .p-paginator-page,
    .p-paginator-next,
    .p-paginator-last,
    .p-paginator-first,
    .p-paginator-prev {
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        user-select: none;
        overflow: hidden;
        position: relative;
        background: dt('paginator.nav.button.background');
        border: 0 none;
        color: dt('paginator.nav.button.color');
        min-width: dt('paginator.nav.button.width');
        height: dt('paginator.nav.button.height');
        transition:
            background dt('paginator.transition.duration'),
            color dt('paginator.transition.duration'),
            outline-color dt('paginator.transition.duration'),
            box-shadow dt('paginator.transition.duration');
        border-radius: dt('paginator.nav.button.border.radius');
        padding: 0;
        margin: 0;
    }

    .p-paginator-page:focus-visible,
    .p-paginator-next:focus-visible,
    .p-paginator-last:focus-visible,
    .p-paginator-first:focus-visible,
    .p-paginator-prev:focus-visible {
        box-shadow: dt('paginator.nav.button.focus.ring.shadow');
        outline: dt('paginator.nav.button.focus.ring.width') dt('paginator.nav.button.focus.ring.style') dt('paginator.nav.button.focus.ring.color');
        outline-offset: dt('paginator.nav.button.focus.ring.offset');
    }

    .p-paginator-page:not(.p-disabled):not(.p-paginator-page-selected):hover,
    .p-paginator-first:not(.p-disabled):hover,
    .p-paginator-prev:not(.p-disabled):hover,
    .p-paginator-next:not(.p-disabled):hover,
    .p-paginator-last:not(.p-disabled):hover {
        background: dt('paginator.nav.button.hover.background');
        color: dt('paginator.nav.button.hover.color');
    }

    .p-paginator-page.p-paginator-page-selected {
        background: dt('paginator.nav.button.selected.background');
        color: dt('paginator.nav.button.selected.color');
    }

    .p-paginator-current {
        color: dt('paginator.current.page.report.color');
    }

    .p-paginator-pages {
        display: flex;
        align-items: center;
        gap: dt('paginator.gap');
    }

    .p-paginator-jtp-input .p-inputtext {
        max-width: dt('paginator.jump.to.page.input.max.width');
    }

    .p-paginator-first:dir(rtl),
    .p-paginator-prev:dir(rtl),
    .p-paginator-next:dir(rtl),
    .p-paginator-last:dir(rtl) {
        transform: rotate(180deg);
    }
`;var ar=["dropdownicon"],sr=["firstpagelinkicon"],lr=["previouspagelinkicon"],cr=["lastpagelinkicon"],dr=["nextpagelinkicon"],Vt=t=>({$implicit:t}),pr=t=>({pageLink:t});function ur(t,o){t&1&&V(0)}function mr(t,o){if(t&1&&(g(0,"div",10),p(1,ur,1,0,"ng-container",11),f()),t&2){let e=l();u(e.cx("contentStart")),s("pBind",e.ptm("contentStart")),c(),s("ngTemplateOutlet",e.templateLeft)("ngTemplateOutletContext",ce(5,Vt,e.paginatorState))}}function hr(t,o){if(t&1&&(g(0,"span",10),le(1),f()),t&2){let e=l();u(e.cx("current")),s("pBind",e.ptm("current")),c(),he(e.currentPageReport)}}function br(t,o){if(t&1&&(D(),S(0,"svg",14)),t&2){let e=l(2);u(e.cx("firstIcon")),s("pBind",e.ptm("firstIcon"))}}function gr(t,o){}function fr(t,o){t&1&&p(0,gr,0,0,"ng-template")}function _r(t,o){if(t&1&&(g(0,"span"),p(1,fr,1,0,null,15),f()),t&2){let e=l(2);u(e.cx("firstIcon")),c(),s("ngTemplateOutlet",e.firstPageLinkIconTemplate||e._firstPageLinkIconTemplate)}}function yr(t,o){if(t&1){let e=F();g(0,"button",12),M("click",function(n){h(e);let r=l();return b(r.changePageToFirst(n))}),p(1,br,1,3,"svg",13)(2,_r,2,3,"span",4),f()}if(t&2){let e=l();u(e.cx("first")),s("pBind",e.ptm("first")),v("aria-label",e.getAriaLabel("firstPageLabel")),c(),s("ngIf",!e.firstPageLinkIconTemplate&&!e._firstPageLinkIconTemplate),c(),s("ngIf",e.firstPageLinkIconTemplate||e._firstPageLinkIconTemplate)}}function vr(t,o){if(t&1&&(D(),S(0,"svg",16)),t&2){let e=l();u(e.cx("prevIcon")),s("pBind",e.ptm("prevIcon"))}}function Cr(t,o){}function xr(t,o){t&1&&p(0,Cr,0,0,"ng-template")}function wr(t,o){if(t&1&&(g(0,"span"),p(1,xr,1,0,null,15),f()),t&2){let e=l();u(e.cx("prevIcon")),c(),s("ngTemplateOutlet",e.previousPageLinkIconTemplate||e._previousPageLinkIconTemplate)}}function Ir(t,o){if(t&1){let e=F();g(0,"button",12),M("click",function(n){let r=h(e).$implicit,a=l(2);return b(a.onPageLinkClick(n,r-1))}),le(1),f()}if(t&2){let e=o.$implicit,i=l(2);u(i.cx("page",ce(6,pr,e))),s("pBind",i.ptm("page")),v("aria-label",i.getPageAriaLabel(e))("aria-current",e-1==i.getPage()?"page":void 0),c(),vt(" ",i.getLocalization(e)," ")}}function kr(t,o){if(t&1&&(g(0,"span",10),p(1,Ir,2,8,"button",17),f()),t&2){let e=l();u(e.cx("pages")),s("pBind",e.ptm("pages")),c(),s("ngForOf",e.pageLinks)}}function Tr(t,o){if(t&1&&le(0),t&2){let e=l(2);he(e.currentPageReport)}}function Sr(t,o){t&1&&V(0)}function Er(t,o){if(t&1&&p(0,Sr,1,0,"ng-container",11),t&2){let e=o.$implicit,i=l(3);s("ngTemplateOutlet",i.jumpToPageItemTemplate)("ngTemplateOutletContext",ce(2,Vt,e))}}function Br(t,o){t&1&&(R(0),p(1,Er,1,4,"ng-template",21),z())}function Pr(t,o){t&1&&V(0)}function Dr(t,o){if(t&1&&p(0,Pr,1,0,"ng-container",15),t&2){let e=l(3);s("ngTemplateOutlet",e.dropdownIconTemplate||e._dropdownIconTemplate)}}function Mr(t,o){t&1&&p(0,Dr,1,1,"ng-template",22)}function Lr(t,o){if(t&1){let e=F();g(0,"p-select",18),M("onChange",function(n){h(e);let r=l();return b(r.onPageDropdownChange(n))}),p(1,Tr,1,1,"ng-template",19)(2,Br,2,0,"ng-container",20)(3,Mr,1,0,null,20),f()}if(t&2){let e=l();s("options",e.pageItems)("ngModel",e.getPage())("disabled",e.empty())("styleClass",e.cx("pcJumpToPageDropdown"))("appendTo",e.dropdownAppendTo||e.$appendTo())("scrollHeight",e.dropdownScrollHeight)("pt",e.ptm("pcJumpToPageDropdown"))("unstyled",e.unstyled()),v("aria-label",e.getAriaLabel("jumpToPageDropdownLabel")),c(2),s("ngIf",e.jumpToPageItemTemplate),c(),s("ngIf",e.dropdownIconTemplate||e._dropdownIconTemplate)}}function Or(t,o){if(t&1&&(D(),S(0,"svg",23)),t&2){let e=l();u(e.cx("nextIcon")),s("pBind",e.ptm("nextIcon"))}}function Fr(t,o){}function Nr(t,o){t&1&&p(0,Fr,0,0,"ng-template")}function Vr(t,o){if(t&1&&(g(0,"span"),p(1,Nr,1,0,null,15),f()),t&2){let e=l();u(e.cx("nextIcon")),c(),s("ngTemplateOutlet",e.nextPageLinkIconTemplate||e._nextPageLinkIconTemplate)}}function Ar(t,o){if(t&1&&(D(),S(0,"svg",25)),t&2){let e=l(2);u(e.cx("lastIcon")),s("pBind",e.ptm("lastIcon"))}}function Rr(t,o){}function zr(t,o){t&1&&p(0,Rr,0,0,"ng-template")}function Hr(t,o){if(t&1&&(g(0,"span"),p(1,zr,1,0,null,15),f()),t&2){let e=l(2);u(e.cx("lastIcon")),c(),s("ngTemplateOutlet",e.lastPageLinkIconTemplate||e._lastPageLinkIconTemplate)}}function $r(t,o){if(t&1){let e=F();g(0,"button",2),M("click",function(n){h(e);let r=l();return b(r.changePageToLast(n))}),p(1,Ar,1,3,"svg",24)(2,Hr,2,3,"span",4),f()}if(t&2){let e=l();u(e.cx("last")),s("pBind",e.ptm("last"))("disabled",e.isLastPage()||e.empty()),v("aria-label",e.getAriaLabel("lastPageLabel")),c(),s("ngIf",!e.lastPageLinkIconTemplate&&!e._lastPageLinkIconTemplate),c(),s("ngIf",e.lastPageLinkIconTemplate||e._lastPageLinkIconTemplate)}}function Ur(t,o){if(t&1){let e=F();g(0,"p-inputnumber",26),M("ngModelChange",function(n){h(e);let r=l();return b(r.changePage(n-1))}),f()}if(t&2){let e=l();u(e.cx("pcJumpToPageInput")),s("pt",e.ptm("pcJumpToPageInput"))("ngModel",e.currentPage())("disabled",e.empty())("unstyled",e.unstyled())}}function jr(t,o){t&1&&V(0)}function Gr(t,o){if(t&1&&p(0,jr,1,0,"ng-container",11),t&2){let e=o.$implicit,i=l(3);s("ngTemplateOutlet",i.dropdownItemTemplate)("ngTemplateOutletContext",ce(2,Vt,e))}}function qr(t,o){t&1&&(R(0),p(1,Gr,1,4,"ng-template",21),z())}function Wr(t,o){t&1&&V(0)}function Qr(t,o){if(t&1&&p(0,Wr,1,0,"ng-container",15),t&2){let e=l(3);s("ngTemplateOutlet",e.dropdownIconTemplate||e._dropdownIconTemplate)}}function Kr(t,o){t&1&&p(0,Qr,1,1,"ng-template",22)}function Zr(t,o){if(t&1){let e=F();g(0,"p-select",27),kn("ngModelChange",function(n){h(e);let r=l();return In(r.rows,n)||(r.rows=n),b(n)}),M("onChange",function(n){h(e);let r=l();return b(r.onRppChange(n))}),p(1,qr,2,0,"ng-container",20)(2,Kr,1,0,null,20),f()}if(t&2){let e=l();s("options",e.rowsPerPageItems),wn("ngModel",e.rows),s("styleClass",e.cx("pcRowPerPageDropdown"))("disabled",e.empty())("appendTo",e.dropdownAppendTo||e.$appendTo())("scrollHeight",e.dropdownScrollHeight)("ariaLabel",e.getAriaLabel("rowsPerPageLabel"))("pt",e.ptm("pcRowPerPageDropdown"))("unstyled",e.unstyled()),c(),s("ngIf",e.dropdownItemTemplate),c(),s("ngIf",e.dropdownIconTemplate||e._dropdownIconTemplate)}}function Jr(t,o){t&1&&V(0)}function Yr(t,o){if(t&1&&(g(0,"div",10),p(1,Jr,1,0,"ng-container",11),f()),t&2){let e=l();u(e.cx("contentEnd")),s("pBind",e.ptm("contentEnd")),c(),s("ngTemplateOutlet",e.templateRight)("ngTemplateOutletContext",ce(5,Vt,e.paginatorState))}}var Xr={paginator:({instance:t})=>["p-paginator p-component"],content:"p-paginator-content",contentStart:"p-paginator-content-start",contentEnd:"p-paginator-content-end",first:({instance:t})=>["p-paginator-first",{"p-disabled":t.isFirstPage()||t.empty()}],firstIcon:"p-paginator-first-icon",prev:({instance:t})=>["p-paginator-prev",{"p-disabled":t.isFirstPage()||t.empty()}],prevIcon:"p-paginator-prev-icon",next:({instance:t})=>["p-paginator-next",{"p-disabled":t.isLastPage()||t.empty()}],nextIcon:"p-paginator-next-icon",last:({instance:t})=>["p-paginator-last",{"p-disabled":t.isLastPage()||t.empty()}],lastIcon:"p-paginator-last-icon",pages:"p-paginator-pages",page:({instance:t,pageLink:o})=>["p-paginator-page",{"p-paginator-page-selected":o-1==t.getPage()}],current:"p-paginator-current",pcRowPerPageDropdown:"p-paginator-rpp-dropdown",pcJumpToPageDropdown:"p-paginator-jtp-dropdown",pcJumpToPageInput:"p-paginator-jtp-input"},ki=(()=>{class t extends J{name="paginator";style=Ii;classes=Xr;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var Ti=new Q("PAGINATOR_INSTANCE"),an=(()=>{class t extends te{componentName="Paginator";bindDirectiveInstance=m(w,{self:!0});$pcPaginator=m(Ti,{optional:!0,skipSelf:!0})??void 0;onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}pageLinkSize=5;styleClass;alwaysShow=!0;dropdownAppendTo;templateLeft;templateRight;dropdownScrollHeight="200px";currentPageReportTemplate="{currentPage} of {totalPages}";showCurrentPageReport;showFirstLastIcon=!0;totalRecords=0;rows=0;rowsPerPageOptions;showJumpToPageDropdown;showJumpToPageInput;jumpToPageItemTemplate;showPageLinks=!0;locale;dropdownItemTemplate;get first(){return this._first}set first(e){this._first=e}appendTo=A(void 0);onPageChange=new O;dropdownIconTemplate;firstPageLinkIconTemplate;previousPageLinkIconTemplate;lastPageLinkIconTemplate;nextPageLinkIconTemplate;templates;_dropdownIconTemplate;_firstPageLinkIconTemplate;_previousPageLinkIconTemplate;_lastPageLinkIconTemplate;_nextPageLinkIconTemplate;pageLinks;pageItems;rowsPerPageItems;paginatorState;_first=0;_page=0;_componentStyle=m(ki);$appendTo=oe(()=>this.appendTo()||this.config.overlayAppendTo());get display(){return this.alwaysShow||this.pageLinks&&this.pageLinks.length>1?null:"none"}constructor(){super()}onInit(){this.updatePaginatorState()}onAfterContentInit(){this.templates.forEach(e=>{switch(e.getType()){case"dropdownicon":this._dropdownIconTemplate=e.template;break;case"firstpagelinkicon":this._firstPageLinkIconTemplate=e.template;break;case"previouspagelinkicon":this._previousPageLinkIconTemplate=e.template;break;case"lastpagelinkicon":this._lastPageLinkIconTemplate=e.template;break;case"nextpagelinkicon":this._nextPageLinkIconTemplate=e.template;break}})}getAriaLabel(e){return this.config.translation.aria?this.config.translation.aria[e]:void 0}getPageAriaLabel(e){return this.config.translation.aria?this.config.translation.aria.pageLabel?.replace(/{page}/g,`${e}`):void 0}getLocalization(e){let i=[...new Intl.NumberFormat(this.locale,{useGrouping:!1}).format(9876543210)].reverse(),n=new Map(i.map((r,a)=>[a,r]));return e>9?String(e).split("").map(a=>n.get(Number(a))).join(""):n.get(e)}onChanges(e){e.totalRecords&&(this.updatePageLinks(),this.updatePaginatorState(),this.updateFirst(),this.updateRowsPerPageOptions()),e.first&&(this._first=e.first.currentValue,this.updatePageLinks(),this.updatePaginatorState()),e.rows&&(this.updatePageLinks(),this.updatePaginatorState()),e.rowsPerPageOptions&&this.updateRowsPerPageOptions(),e.pageLinkSize&&this.updatePageLinks()}updateRowsPerPageOptions(){if(this.rowsPerPageOptions){this.rowsPerPageItems=[];let e=null;for(let i of this.rowsPerPageOptions)typeof i=="object"&&i.showAll?e={label:i.showAll,value:this.totalRecords}:this.rowsPerPageItems.push({label:String(this.getLocalization(i)),value:i});e&&this.rowsPerPageItems.push(e)}}isFirstPage(){return this.getPage()===0}isLastPage(){return this.getPage()===this.getPageCount()-1}getPageCount(){return Math.ceil(this.totalRecords/this.rows)}calculatePageLinkBoundaries(){let e=this.getPageCount(),i=Math.min(this.pageLinkSize,e),n=Math.max(0,Math.ceil(this.getPage()-i/2)),r=Math.min(e-1,n+i-1);var a=this.pageLinkSize-(r-n+1);return n=Math.max(0,n-a),[n,r]}updatePageLinks(){this.pageLinks=[];let e=this.calculatePageLinkBoundaries(),i=e[0],n=e[1];for(let r=i;r<=n;r++)this.pageLinks.push(r+1);if(this.showJumpToPageDropdown){this.pageItems=[];for(let r=0;r<this.getPageCount();r++)this.pageItems.push({label:String(r+1),value:r})}}changePage(e){var i=this.getPageCount();if(e>=0&&e<i){this._first=this.rows*e;var n={page:e,first:this.first,rows:this.rows,pageCount:i};this.updatePageLinks(),this.onPageChange.emit(n),this.updatePaginatorState()}}updateFirst(){let e=this.getPage();e>0&&this.totalRecords&&this.first>=this.totalRecords&&Promise.resolve(null).then(()=>this.changePage(e-1))}getPage(){return Math.floor(this.first/this.rows)}changePageToFirst(e){this.isFirstPage()||this.changePage(0),e.preventDefault()}changePageToPrev(e){this.changePage(this.getPage()-1),e.preventDefault()}changePageToNext(e){this.changePage(this.getPage()+1),e.preventDefault()}changePageToLast(e){this.isLastPage()||this.changePage(this.getPageCount()-1),e.preventDefault()}onPageLinkClick(e,i){this.changePage(i),e.preventDefault()}onRppChange(e){this.changePage(this.getPage())}onPageDropdownChange(e){this.changePage(e.value)}updatePaginatorState(){this.paginatorState={page:this.getPage(),pageCount:this.getPageCount(),rows:this.rows,first:this.first,totalRecords:this.totalRecords}}empty(){return this.getPageCount()===0}currentPage(){return this.getPageCount()>0?this.getPage()+1:0}get currentPageReport(){return this.currentPageReportTemplate.replace("{currentPage}",String(this.currentPage())).replace("{totalPages}",String(this.getPageCount())).replace("{first}",String(this.totalRecords>0?this._first+1:0)).replace("{last}",String(Math.min(this._first+this.rows,this.totalRecords))).replace("{rows}",String(this.rows)).replace("{totalRecords}",String(this.totalRecords))}static \u0275fac=function(i){return new(i||t)};static \u0275cmp=B({type:t,selectors:[["p-paginator"]],contentQueries:function(i,n,r){if(i&1&&ue(r,ar,4)(r,sr,4)(r,lr,4)(r,cr,4)(r,dr,4)(r,me,4),i&2){let a;C(a=x())&&(n.dropdownIconTemplate=a.first),C(a=x())&&(n.firstPageLinkIconTemplate=a.first),C(a=x())&&(n.previousPageLinkIconTemplate=a.first),C(a=x())&&(n.lastPageLinkIconTemplate=a.first),C(a=x())&&(n.nextPageLinkIconTemplate=a.first),C(a=x())&&(n.templates=a)}},hostVars:4,hostBindings:function(i,n){i&2&&(u(n.cn(n.cx("paginator"),n.styleClass)),yt("display",n.display))},inputs:{pageLinkSize:[2,"pageLinkSize","pageLinkSize",H],styleClass:"styleClass",alwaysShow:[2,"alwaysShow","alwaysShow",_],dropdownAppendTo:"dropdownAppendTo",templateLeft:"templateLeft",templateRight:"templateRight",dropdownScrollHeight:"dropdownScrollHeight",currentPageReportTemplate:"currentPageReportTemplate",showCurrentPageReport:[2,"showCurrentPageReport","showCurrentPageReport",_],showFirstLastIcon:[2,"showFirstLastIcon","showFirstLastIcon",_],totalRecords:[2,"totalRecords","totalRecords",H],rows:[2,"rows","rows",H],rowsPerPageOptions:"rowsPerPageOptions",showJumpToPageDropdown:[2,"showJumpToPageDropdown","showJumpToPageDropdown",_],showJumpToPageInput:[2,"showJumpToPageInput","showJumpToPageInput",_],jumpToPageItemTemplate:"jumpToPageItemTemplate",showPageLinks:[2,"showPageLinks","showPageLinks",_],locale:"locale",dropdownItemTemplate:"dropdownItemTemplate",first:"first",appendTo:[1,"appendTo"]},outputs:{onPageChange:"onPageChange"},features:[G([ki,{provide:Ti,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:15,vars:23,consts:[[3,"pBind","class",4,"ngIf"],["type","button","pRipple","",3,"pBind","class","click",4,"ngIf"],["type","button","pRipple","",3,"click","pBind","disabled"],["data-p-icon","angle-left",3,"pBind","class",4,"ngIf"],[3,"class",4,"ngIf"],[3,"options","ngModel","disabled","styleClass","appendTo","scrollHeight","pt","unstyled","onChange",4,"ngIf"],["data-p-icon","angle-right",3,"pBind","class",4,"ngIf"],["type","button","pRipple","",3,"pBind","disabled","class","click",4,"ngIf"],[3,"pt","ngModel","class","disabled","unstyled","ngModelChange",4,"ngIf"],[3,"options","ngModel","styleClass","disabled","appendTo","scrollHeight","ariaLabel","pt","unstyled","ngModelChange","onChange",4,"ngIf"],[3,"pBind"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],["type","button","pRipple","",3,"click","pBind"],["data-p-icon","angle-double-left",3,"pBind","class",4,"ngIf"],["data-p-icon","angle-double-left",3,"pBind"],[4,"ngTemplateOutlet"],["data-p-icon","angle-left",3,"pBind"],["type","button","pRipple","",3,"pBind","class","click",4,"ngFor","ngForOf"],[3,"onChange","options","ngModel","disabled","styleClass","appendTo","scrollHeight","pt","unstyled"],["pTemplate","selectedItem"],[4,"ngIf"],["pTemplate","item"],["pTemplate","dropdownicon"],["data-p-icon","angle-right",3,"pBind"],["data-p-icon","angle-double-right",3,"pBind","class",4,"ngIf"],["data-p-icon","angle-double-right",3,"pBind"],[3,"ngModelChange","pt","ngModel","disabled","unstyled"],[3,"ngModelChange","onChange","options","ngModel","styleClass","disabled","appendTo","scrollHeight","ariaLabel","pt","unstyled"]],template:function(i,n){i&1&&(p(0,mr,2,7,"div",0)(1,hr,2,4,"span",0)(2,yr,3,6,"button",1),g(3,"button",2),M("click",function(a){return n.changePageToPrev(a)}),p(4,vr,1,3,"svg",3)(5,wr,2,3,"span",4),f(),p(6,kr,2,4,"span",0)(7,Lr,4,11,"p-select",5),g(8,"button",2),M("click",function(a){return n.changePageToNext(a)}),p(9,Or,1,3,"svg",6)(10,Vr,2,3,"span",4),f(),p(11,$r,3,7,"button",7)(12,Ur,1,6,"p-inputnumber",8)(13,Zr,3,11,"p-select",9)(14,Yr,2,7,"div",0)),i&2&&(s("ngIf",n.templateLeft),c(),s("ngIf",n.showCurrentPageReport),c(),s("ngIf",n.showFirstLastIcon),c(),u(n.cx("prev")),s("pBind",n.ptm("prev"))("disabled",n.isFirstPage()||n.empty()),v("aria-label",n.getAriaLabel("prevPageLabel")),c(),s("ngIf",!n.previousPageLinkIconTemplate&&!n._previousPageLinkIconTemplate),c(),s("ngIf",n.previousPageLinkIconTemplate||n._previousPageLinkIconTemplate),c(),s("ngIf",n.showPageLinks),c(),s("ngIf",n.showJumpToPageDropdown),c(),u(n.cx("next")),s("pBind",n.ptm("next"))("disabled",n.isLastPage()||n.empty()),v("aria-label",n.getAriaLabel("nextPageLabel")),c(),s("ngIf",!n.nextPageLinkIconTemplate&&!n._nextPageLinkIconTemplate),c(),s("ngIf",n.nextPageLinkIconTemplate||n._nextPageLinkIconTemplate),c(),s("ngIf",n.showFirstLastIcon),c(),s("ngIf",n.showJumpToPageInput),c(),s("ngIf",n.rowsPerPageOptions),c(),s("ngIf",n.templateRight))},dependencies:[j,Ct,de,pe,si,Nt,Zn,Qn,Kn,at,hi,bi,fi,_i,P,me,w],encapsulation:2,changeDetection:0})}return t})(),Si=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[an,P,P]})}return t})();var Ei=`
    .p-dataview {
        position: relative;
        display: block;
        border-color: dt('dataview.border.color');
        border-width: dt('dataview.border.width');
        border-style: solid;
        border-radius: dt('dataview.border.radius');
        padding: dt('dataview.padding');
    }

    .p-dataview-header {
        background: dt('dataview.header.background');
        color: dt('dataview.header.color');
        border-color: dt('dataview.header.border.color');
        border-width: dt('dataview.header.border.width');
        border-style: solid;
        padding: dt('dataview.header.padding');
        border-radius: dt('dataview.header.border.radius');
    }

    .p-dataview-content {
        background: dt('dataview.content.background');
        border-color: dt('dataview.content.border.color');
        border-width: dt('dataview.content.border.width');
        border-style: solid;
        color: dt('dataview.content.color');
        padding: dt('dataview.content.padding');
        border-radius: dt('dataview.content.border.radius');
    }

    .p-dataview-footer {
        background: dt('dataview.footer.background');
        color: dt('dataview.footer.color');
        border-color: dt('dataview.footer.border.color');
        border-width: dt('dataview.footer.border.width');
        border-style: solid;
        padding: dt('dataview.footer.padding');
        border-radius: dt('dataview.footer.border.radius');
    }

    .p-dataview-paginator-top {
        border-width: dt('dataview.paginator.top.border.width');
        border-color: dt('dataview.paginator.top.border.color');
        border-style: solid;
    }

    .p-dataview-paginator-bottom {
        border-width: dt('dataview.paginator.bottom.border.width');
        border-color: dt('dataview.paginator.bottom.border.color');
        border-style: solid;
    }

    .p-dataview-loading-overlay {
        position: absolute;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 2;
    }
`;var ta=["list"],na=["grid"],ia=["header"],oa=["emptymessage"],ra=["footer"],aa=["paginatorleft"],sa=["paginatorright"],la=["paginatordropdownitem"],ca=["loadingicon"],da=["listicon"],pa=["gridicon"],ua=[[["p-header"]],[["p-footer"]]],ma=["p-header","p-footer"],ha=()=>({position:"top"}),Di=t=>({$implicit:t}),ba=()=>({position:"bottom"});function ga(t,o){if(t&1&&S(0,"i"),t&2){let e=l(2);u(e.cn(e.cx("loadingIcon"),"pi-spin"+e.loadingIcon))}}function fa(t,o){}function _a(t,o){t&1&&p(0,fa,0,0,"ng-template")}function ya(t,o){if(t&1&&(R(0),D(),S(1,"svg",5),p(2,_a,1,0,null,6),z()),t&2){let e=l(2);c(),u(e.cx("loadingIcon")),s("pBind",e.ptm("loadingIcon"))("spin",!0),c(),s("ngTemplateOutlet",e.loadingicon)}}function va(t,o){if(t&1&&(g(0,"div",3)(1,"div",3),ae(2,ga,1,2,"i",4)(3,ya,3,5,"ng-container"),f()()),t&2){let e=l();u(e.cx("loading")),s("pBind",e.ptm("loading")),c(),u(e.cx("loadingOverlay")),s("pBind",e.ptm("loadingOverlay")),c(),se(e.loadingIcon?2:3)}}function Ca(t,o){t&1&&V(0)}function xa(t,o){if(t&1&&(g(0,"div",3),Ce(1),p(2,Ca,1,0,"ng-container",6),f()),t&2){let e=l();u(e.cx("header")),s("pBind",e.ptm("header")),c(2),s("ngTemplateOutlet",e.headerTemplate)}}function wa(t,o){if(t&1){let e=F();g(0,"p-paginator",7),M("onPageChange",function(n){h(e);let r=l();return b(r.paginate(n))}),f()}if(t&2){let e=l();s("rows",e.rows)("first",e.first)("totalRecords",e.totalRecords)("pageLinkSize",e.pageLinks)("alwaysShow",e.alwaysShowPaginator)("rowsPerPageOptions",e.rowsPerPageOptions)("appendTo",e.paginatorDropdownAppendTo)("dropdownScrollHeight",e.paginatorDropdownScrollHeight)("templateLeft",e.paginatorleft)("templateRight",e.paginatorright)("currentPageReportTemplate",e.currentPageReportTemplate)("showFirstLastIcon",e.showFirstLastIcon)("dropdownItemTemplate",e.paginatordropdownitem)("showCurrentPageReport",e.showCurrentPageReport)("showJumpToPageDropdown",e.showJumpToPageDropdown)("showPageLinks",e.showPageLinks)("styleClass",e.cn(e.cx("pcPaginator",pt(19,ha)),e.paginatorStyleClass))("pt",e.ptm("pcPaginator"))("unstyled",e.unstyled())}}function Ia(t,o){t&1&&V(0)}function ka(t,o){if(t&1&&(p(0,Ia,1,0,"ng-container",8),Xe(1,"slice")),t&2){let e=l();s("ngTemplateOutlet",e.listTemplate)("ngTemplateOutletContext",ce(6,Di,e.paginator?Qt(1,2,e.filteredValue||e.value,e.lazy?0:e.first,(e.lazy?0:e.first)+e.rows):e.filteredValue||e.value))}}function Ta(t,o){t&1&&V(0)}function Sa(t,o){if(t&1&&(p(0,Ta,1,0,"ng-container",8),Xe(1,"slice")),t&2){let e=l();s("ngTemplateOutlet",e.gridTemplate)("ngTemplateOutletContext",ce(6,Di,e.paginator?Qt(1,2,e.filteredValue||e.value,e.lazy?0:e.first,(e.lazy?0:e.first)+e.rows):e.filteredValue||e.value))}}function Ea(t,o){if(t&1&&(R(0),le(1),z()),t&2){let e=l(2);c(),vt(" ",e.emptyMessageLabel," ")}}function Ba(t,o){t&1&&V(0,null,0)}function Pa(t,o){if(t&1&&(g(0,"div",3),p(1,Ea,2,1,"ng-container",9)(2,Ba,2,0,"ng-container",6),f()),t&2){let e=l();u(e.cx("emptyMessage")),s("pBind",e.ptm("emptyMessage")),c(),s("ngIf",!e.emptymessageTemplate)("ngIfElse",e.empty),c(),s("ngTemplateOutlet",e.emptymessageTemplate)}}function Da(t,o){if(t&1){let e=F();g(0,"p-paginator",7),M("onPageChange",function(n){h(e);let r=l();return b(r.paginate(n))}),f()}if(t&2){let e=l();s("rows",e.rows)("first",e.first)("totalRecords",e.totalRecords)("pageLinkSize",e.pageLinks)("alwaysShow",e.alwaysShowPaginator)("rowsPerPageOptions",e.rowsPerPageOptions)("appendTo",e.paginatorDropdownAppendTo)("dropdownScrollHeight",e.paginatorDropdownScrollHeight)("templateLeft",e.paginatorleft)("templateRight",e.paginatorright)("currentPageReportTemplate",e.currentPageReportTemplate)("showFirstLastIcon",e.showFirstLastIcon)("dropdownItemTemplate",e.paginatordropdownitem)("showCurrentPageReport",e.showCurrentPageReport)("showJumpToPageDropdown",e.showJumpToPageDropdown)("showPageLinks",e.showPageLinks)("styleClass",e.cn(e.cx("pcPaginator",pt(19,ba)),e.paginatorStyleClass))("pt",e.ptm("pcPaginator"))("unstyled",e.unstyled())}}function Ma(t,o){t&1&&V(0)}function La(t,o){if(t&1&&(g(0,"div",3),Ce(1,1),p(2,Ma,1,0,"ng-container",6),f()),t&2){let e=l();u(e.cx("footer")),s("pBind",e.ptm("footer")),c(2),s("ngTemplateOutlet",e.footerTemplate)}}var Oa={root:({instance:t})=>["p-dataview p-component",{"p-dataview-list":t.layout==="list","p-dataview-grid":t.layout==="grid"}],header:"p-dataview-header",loading:"p-dataview-loading",loadingOverlay:"p-dataview-loading-overlay p-overlay-mask",loadingIcon:"p-dataview-loading-icon",pcPaginator:({position:t})=>"p-dataview-paginator-"+t,content:"p-dataview-content",emptyMessage:"p-dataview-empty-message",footer:"p-dataview-footer"},Bi=(()=>{class t extends J{name="dataview";style=Ei;classes=Oa;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var Pi=new Q("DATAVIEW_INSTANCE"),Bp=(()=>{class t extends te{componentName="DataView";bindDirectiveInstance=m(w,{self:!0});$pcDataView=m(Pi,{optional:!0,skipSelf:!0})??void 0;onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}paginator;rows;totalRecords;pageLinks=5;rowsPerPageOptions;paginatorPosition="bottom";paginatorStyleClass;alwaysShowPaginator=!0;paginatorDropdownAppendTo;paginatorDropdownScrollHeight="200px";currentPageReportTemplate="{currentPage} of {totalPages}";showCurrentPageReport;showJumpToPageDropdown;showFirstLastIcon=!0;showPageLinks=!0;lazy;lazyLoadOnInit=!0;emptyMessage="";styleClass;gridStyleClass="";trackBy=(e,i)=>i;filterBy;filterLocale;loading;loadingIcon;first=0;sortField;sortOrder;value;layout="list";onLazyLoad=new O;onPage=new O;onSort=new O;onChangeLayout=new O;listTemplate;gridTemplate;headerTemplate;emptymessageTemplate;footerTemplate;paginatorleft;paginatorright;paginatordropdownitem;loadingicon;listicon;gridicon;header;footer;_value;filteredValue;filterValue;initialized;_layout="list";translationSubscription;_componentStyle=m(Bi);get emptyMessageLabel(){return this.emptyMessage||this.config.getTranslation(Gn.EMPTY_MESSAGE)}filterService=m(Hn);onInit(){this.lazy&&this.lazyLoadOnInit&&this.onLazyLoad.emit(this.createLazyLoadMetadata()),this.translationSubscription=this.config.translationObserver.subscribe(()=>{this.cd.markForCheck()}),this.initialized=!0}onAfterViewInit(){}onChanges(e){e.layout&&!e.layout.firstChange&&this.onChangeLayout.emit({layout:e.layout.currentValue}),e.value&&(this._value=e.value.currentValue,this.updateTotalRecords(),!this.lazy&&this.hasFilter()&&this.filter(this.filterValue)),(e.sortField||e.sortOrder)&&(!this.lazy||this.initialized)&&this.sort()}updateTotalRecords(){this.totalRecords=this.lazy?this.totalRecords:this._value?this._value.length:0}paginate(e){this.first=e.first,this.rows=e.rows,this.lazy&&this.onLazyLoad.emit(this.createLazyLoadMetadata()),this.onPage.emit({first:this.first,rows:this.rows})}sort(){this.first=0,this.lazy?this.onLazyLoad.emit(this.createLazyLoadMetadata()):this.value&&(this.value.sort((e,i)=>{let n=tn(e,this.sortField),r=tn(i,this.sortField),a;return n==null&&r!=null?a=-1:n!=null&&r==null?a=1:n==null&&r==null?a=0:typeof n=="string"&&typeof r=="string"?a=n.localeCompare(r):a=n<r?-1:n>r?1:0,this.sortOrder*a}),this.hasFilter()&&this.filter(this.filterValue)),this.onSort.emit({sortField:this.sortField,sortOrder:this.sortOrder})}isEmpty(){let e=this.filteredValue||this.value;return e==null||e.length==0}createLazyLoadMetadata(){return{first:this.first,rows:this.rows,sortField:this.sortField,sortOrder:this.sortOrder}}getBlockableElement(){return this.el.nativeElement.children[0]}filter(e,i="contains"){if(this.filterValue=e,this.value&&this.value.length){let n=this.filterBy.split(",");this.filteredValue=this.filterService.filter(this.value,n,e,i,this.filterLocale),this.filteredValue.length===this.value.length&&(this.filteredValue=null),this.paginator&&(this.first=0,this.totalRecords=this.filteredValue?this.filteredValue.length:this.value?this.value.length:0),this.cd.markForCheck()}}hasFilter(){return this.filterValue&&this.filterValue.trim().length>0}onDestroy(){this.translationSubscription&&this.translationSubscription.unsubscribe()}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-dataView"],["p-dataview"],["p-data-view"]],contentQueries:function(i,n,r){if(i&1&&ue(r,ta,5)(r,na,5)(r,ia,5)(r,oa,5)(r,ra,5)(r,aa,5)(r,sa,5)(r,la,5)(r,ca,5)(r,da,5)(r,pa,5)(r,Un,5)(r,jn,5),i&2){let a;C(a=x())&&(n.listTemplate=a.first),C(a=x())&&(n.gridTemplate=a.first),C(a=x())&&(n.headerTemplate=a.first),C(a=x())&&(n.emptymessageTemplate=a.first),C(a=x())&&(n.footerTemplate=a.first),C(a=x())&&(n.paginatorleft=a.first),C(a=x())&&(n.paginatorright=a.first),C(a=x())&&(n.paginatordropdownitem=a.first),C(a=x())&&(n.loadingicon=a.first),C(a=x())&&(n.listicon=a.first),C(a=x())&&(n.gridicon=a.first),C(a=x())&&(n.header=a.first),C(a=x())&&(n.footer=a.first)}},hostVars:2,hostBindings:function(i,n){i&2&&u(n.cn(n.cx("root"),n.styleClass))},inputs:{paginator:[2,"paginator","paginator",_],rows:[2,"rows","rows",H],totalRecords:[2,"totalRecords","totalRecords",H],pageLinks:[2,"pageLinks","pageLinks",H],rowsPerPageOptions:"rowsPerPageOptions",paginatorPosition:"paginatorPosition",paginatorStyleClass:"paginatorStyleClass",alwaysShowPaginator:[2,"alwaysShowPaginator","alwaysShowPaginator",_],paginatorDropdownAppendTo:"paginatorDropdownAppendTo",paginatorDropdownScrollHeight:"paginatorDropdownScrollHeight",currentPageReportTemplate:"currentPageReportTemplate",showCurrentPageReport:[2,"showCurrentPageReport","showCurrentPageReport",_],showJumpToPageDropdown:[2,"showJumpToPageDropdown","showJumpToPageDropdown",_],showFirstLastIcon:[2,"showFirstLastIcon","showFirstLastIcon",_],showPageLinks:[2,"showPageLinks","showPageLinks",_],lazy:[2,"lazy","lazy",_],lazyLoadOnInit:[2,"lazyLoadOnInit","lazyLoadOnInit",_],emptyMessage:"emptyMessage",styleClass:"styleClass",gridStyleClass:"gridStyleClass",trackBy:"trackBy",filterBy:"filterBy",filterLocale:"filterLocale",loading:[2,"loading","loading",_],loadingIcon:"loadingIcon",first:[2,"first","first",H],sortField:"sortField",sortOrder:[2,"sortOrder","sortOrder",H],value:"value",layout:"layout"},outputs:{onLazyLoad:"onLazyLoad",onPage:"onPage",onSort:"onSort",onChangeLayout:"onChangeLayout"},features:[G([Bi,{provide:Pi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],ngContentSelectors:ma,decls:9,vars:11,consts:[["empty",""],[3,"pBind","class"],[3,"rows","first","totalRecords","pageLinkSize","alwaysShow","rowsPerPageOptions","appendTo","dropdownScrollHeight","templateLeft","templateRight","currentPageReportTemplate","showFirstLastIcon","dropdownItemTemplate","showCurrentPageReport","showJumpToPageDropdown","showPageLinks","styleClass","pt","unstyled"],[3,"pBind"],[3,"class"],["data-p-icon","spinner",3,"pBind","spin"],[4,"ngTemplateOutlet"],[3,"onPageChange","rows","first","totalRecords","pageLinkSize","alwaysShow","rowsPerPageOptions","appendTo","dropdownScrollHeight","templateLeft","templateRight","currentPageReportTemplate","showFirstLastIcon","dropdownItemTemplate","showCurrentPageReport","showJumpToPageDropdown","showPageLinks","styleClass","pt","unstyled"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],[4,"ngIf","ngIfElse"]],template:function(i,n){i&1&&(De(ua),ae(0,va,4,7,"div",1),ae(1,xa,3,4,"div",1),ae(2,wa,1,20,"p-paginator",2),g(3,"div",3),ae(4,ka,2,8,"ng-container"),ae(5,Sa,2,8,"ng-container"),ae(6,Pa,3,6,"div",1),f(),ae(7,Da,1,20,"p-paginator",2),ae(8,La,3,4,"div",1)),i&2&&(se(n.loading?0:-1),c(),se(n.header||n.headerTemplate?1:-1),c(),se(n.paginator&&(n.paginatorPosition==="top"||n.paginatorPosition=="both")?2:-1),c(),u(n.cx("content")),s("pBind",n.ptm("content")),c(),se(n.layout==="list"?4:-1),c(),se(n.layout==="grid"?5:-1),c(),se(n.isEmpty()&&!n.loading?6:-1),c(),se(n.paginator&&(n.paginatorPosition==="bottom"||n.paginatorPosition=="both")?7:-1),c(),se(n.footer||n.footerTemplate?8:-1))},dependencies:[j,de,pe,Si,an,Mt,P,w,Sn],encapsulation:2,changeDetection:0})}return t})();var Mi=`
    .p-checkbox {
        position: relative;
        display: inline-flex;
        user-select: none;
        vertical-align: bottom;
        width: dt('checkbox.width');
        height: dt('checkbox.height');
    }

    .p-checkbox-input {
        cursor: pointer;
        appearance: none;
        position: absolute;
        inset-block-start: 0;
        inset-inline-start: 0;
        width: 100%;
        height: 100%;
        padding: 0;
        margin: 0;
        opacity: 0;
        z-index: 1;
        outline: 0 none;
        border: 1px solid transparent;
        border-radius: dt('checkbox.border.radius');
    }

    .p-checkbox-box {
        display: flex;
        justify-content: center;
        align-items: center;
        border-radius: dt('checkbox.border.radius');
        border: 1px solid dt('checkbox.border.color');
        background: dt('checkbox.background');
        width: dt('checkbox.width');
        height: dt('checkbox.height');
        transition:
            background dt('checkbox.transition.duration'),
            color dt('checkbox.transition.duration'),
            border-color dt('checkbox.transition.duration'),
            box-shadow dt('checkbox.transition.duration'),
            outline-color dt('checkbox.transition.duration');
        outline-color: transparent;
        box-shadow: dt('checkbox.shadow');
    }

    .p-checkbox-icon {
        transition-duration: dt('checkbox.transition.duration');
        color: dt('checkbox.icon.color');
        font-size: dt('checkbox.icon.size');
        width: dt('checkbox.icon.size');
        height: dt('checkbox.icon.size');
    }

    .p-checkbox:not(.p-disabled):has(.p-checkbox-input:hover) .p-checkbox-box {
        border-color: dt('checkbox.hover.border.color');
    }

    .p-checkbox-checked .p-checkbox-box {
        border-color: dt('checkbox.checked.border.color');
        background: dt('checkbox.checked.background');
    }

    .p-checkbox-checked .p-checkbox-icon {
        color: dt('checkbox.icon.checked.color');
    }

    .p-checkbox-checked:not(.p-disabled):has(.p-checkbox-input:hover) .p-checkbox-box {
        background: dt('checkbox.checked.hover.background');
        border-color: dt('checkbox.checked.hover.border.color');
    }

    .p-checkbox-checked:not(.p-disabled):has(.p-checkbox-input:hover) .p-checkbox-icon {
        color: dt('checkbox.icon.checked.hover.color');
    }

    .p-checkbox:not(.p-disabled):has(.p-checkbox-input:focus-visible) .p-checkbox-box {
        border-color: dt('checkbox.focus.border.color');
        box-shadow: dt('checkbox.focus.ring.shadow');
        outline: dt('checkbox.focus.ring.width') dt('checkbox.focus.ring.style') dt('checkbox.focus.ring.color');
        outline-offset: dt('checkbox.focus.ring.offset');
    }

    .p-checkbox-checked:not(.p-disabled):has(.p-checkbox-input:focus-visible) .p-checkbox-box {
        border-color: dt('checkbox.checked.focus.border.color');
    }

    .p-checkbox.p-invalid > .p-checkbox-box {
        border-color: dt('checkbox.invalid.border.color');
    }

    .p-checkbox.p-variant-filled .p-checkbox-box {
        background: dt('checkbox.filled.background');
    }

    .p-checkbox-checked.p-variant-filled .p-checkbox-box {
        background: dt('checkbox.checked.background');
    }

    .p-checkbox-checked.p-variant-filled:not(.p-disabled):has(.p-checkbox-input:hover) .p-checkbox-box {
        background: dt('checkbox.checked.hover.background');
    }

    .p-checkbox.p-disabled {
        opacity: 1;
    }

    .p-checkbox.p-disabled .p-checkbox-box {
        background: dt('checkbox.disabled.background');
        border-color: dt('checkbox.checked.disabled.border.color');
    }

    .p-checkbox.p-disabled .p-checkbox-box .p-checkbox-icon {
        color: dt('checkbox.icon.disabled.color');
    }

    .p-checkbox-sm,
    .p-checkbox-sm .p-checkbox-box {
        width: dt('checkbox.sm.width');
        height: dt('checkbox.sm.height');
    }

    .p-checkbox-sm .p-checkbox-icon {
        font-size: dt('checkbox.icon.sm.size');
        width: dt('checkbox.icon.sm.size');
        height: dt('checkbox.icon.sm.size');
    }

    .p-checkbox-lg,
    .p-checkbox-lg .p-checkbox-box {
        width: dt('checkbox.lg.width');
        height: dt('checkbox.lg.height');
    }

    .p-checkbox-lg .p-checkbox-icon {
        font-size: dt('checkbox.icon.lg.size');
        width: dt('checkbox.icon.lg.size');
        height: dt('checkbox.icon.lg.size');
    }
`;var Fa=["icon"],Na=["input"],Va=(t,o,e)=>({checked:t,class:o,dataP:e});function Aa(t,o){if(t&1&&S(0,"span",8),t&2){let e=l(3);u(e.cx("icon")),s("ngClass",e.checkboxIcon)("pBind",e.ptm("icon")),v("data-p",e.dataP)}}function Ra(t,o){if(t&1&&(D(),S(0,"svg",9)),t&2){let e=l(3);u(e.cx("icon")),s("pBind",e.ptm("icon")),v("data-p",e.dataP)}}function za(t,o){if(t&1&&(R(0),p(1,Aa,1,5,"span",6)(2,Ra,1,4,"svg",7),z()),t&2){let e=l(2);c(),s("ngIf",e.checkboxIcon),c(),s("ngIf",!e.checkboxIcon)}}function Ha(t,o){if(t&1&&(D(),S(0,"svg",10)),t&2){let e=l(2);u(e.cx("icon")),s("pBind",e.ptm("icon")),v("data-p",e.dataP)}}function $a(t,o){if(t&1&&(R(0),p(1,za,3,2,"ng-container",3)(2,Ha,1,4,"svg",5),z()),t&2){let e=l();c(),s("ngIf",e.checked),c(),s("ngIf",e._indeterminate())}}function Ua(t,o){}function ja(t,o){t&1&&p(0,Ua,0,0,"ng-template")}var Ga=`
    ${Mi}

    /* For PrimeNG */
    p-checkBox.ng-invalid.ng-dirty .p-checkbox-box,
    p-check-box.ng-invalid.ng-dirty .p-checkbox-box,
    p-checkbox.ng-invalid.ng-dirty .p-checkbox-box {
        border-color: dt('checkbox.invalid.border.color');
    }
`,qa={root:({instance:t})=>["p-checkbox p-component",{"p-checkbox-checked p-highlight":t.checked,"p-disabled":t.$disabled(),"p-invalid":t.invalid(),"p-variant-filled":t.$variant()==="filled","p-checkbox-sm p-inputfield-sm":t.size()==="small","p-checkbox-lg p-inputfield-lg":t.size()==="large"}],box:"p-checkbox-box",input:"p-checkbox-input",icon:"p-checkbox-icon"},Li=(()=>{class t extends J{name="checkbox";style=Ga;classes=qa;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var Oi=new Q("CHECKBOX_INSTANCE"),Wa={provide:it,useExisting:Pe(()=>Fi),multi:!0},Fi=(()=>{class t extends Dt{componentName="Checkbox";hostName="";value;binary;ariaLabelledBy;ariaLabel;tabindex;inputId;inputStyle;styleClass;inputClass;indeterminate=!1;formControl;checkboxIcon;readonly;autofocus;trueValue=!0;falseValue=!1;variant=A();size=A();onChange=new O;onFocus=new O;onBlur=new O;inputViewChild;get checked(){return this._indeterminate()?!1:this.binary?this.modelValue()===this.trueValue:zn(this.value,this.modelValue())}_indeterminate=dt(void 0);checkboxIconTemplate;templates;_checkboxIconTemplate;focused=!1;_componentStyle=m(Li);bindDirectiveInstance=m(w,{self:!0});$pcCheckbox=m(Oi,{optional:!0,skipSelf:!0})??void 0;$variant=oe(()=>this.variant()||this.config.inputStyle()||this.config.inputVariant());onAfterContentInit(){this.templates?.forEach(e=>{switch(e.getType()){case"icon":this._checkboxIconTemplate=e.template;break;case"checkboxicon":this._checkboxIconTemplate=e.template;break}})}onChanges(e){e.indeterminate&&this._indeterminate.set(e.indeterminate.currentValue)}onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}updateModel(e){let i,n=this.injector.get(ot,null,{optional:!0,self:!0}),r=n&&!this.formControl?n.value:this.modelValue();this.binary?(i=this._indeterminate()?this.trueValue:this.checked?this.falseValue:this.trueValue,this.writeModelValue(i),this.onModelChange(i)):(this.checked||this._indeterminate()?i=r.filter(a=>!Rn(a,this.value)):i=r?[...r,this.value]:[this.value],this.onModelChange(i),this.writeModelValue(i),this.formControl&&this.formControl.setValue(i)),this._indeterminate()&&this._indeterminate.set(!1),this.onChange.emit({checked:i,originalEvent:e})}handleChange(e){this.readonly||this.updateModel(e)}onInputFocus(e){this.focused=!0,this.onFocus.emit(e)}onInputBlur(e){this.focused=!1,this.onBlur.emit(e),this.onModelTouched()}focus(){this.inputViewChild?.nativeElement.focus()}writeControlValue(e,i){i(e),this.cd.markForCheck()}get dataP(){return this.cn({invalid:this.invalid(),checked:this.checked,disabled:this.$disabled(),filled:this.$variant()==="filled",[this.size()]:this.size()})}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-checkbox"],["p-checkBox"],["p-check-box"]],contentQueries:function(i,n,r){if(i&1&&ue(r,Fa,4)(r,me,4),i&2){let a;C(a=x())&&(n.checkboxIconTemplate=a.first),C(a=x())&&(n.templates=a)}},viewQuery:function(i,n){if(i&1&&Me(Na,5),i&2){let r;C(r=x())&&(n.inputViewChild=r.first)}},hostVars:6,hostBindings:function(i,n){i&2&&(v("data-p-highlight",n.checked)("data-p-checked",n.checked)("data-p-disabled",n.$disabled())("data-p",n.dataP),u(n.cn(n.cx("root"),n.styleClass)))},inputs:{hostName:"hostName",value:"value",binary:[2,"binary","binary",_],ariaLabelledBy:"ariaLabelledBy",ariaLabel:"ariaLabel",tabindex:[2,"tabindex","tabindex",H],inputId:"inputId",inputStyle:"inputStyle",styleClass:"styleClass",inputClass:"inputClass",indeterminate:[2,"indeterminate","indeterminate",_],formControl:"formControl",checkboxIcon:"checkboxIcon",readonly:[2,"readonly","readonly",_],autofocus:[2,"autofocus","autofocus",_],trueValue:"trueValue",falseValue:"falseValue",variant:[1,"variant"],size:[1,"size"]},outputs:{onChange:"onChange",onFocus:"onFocus",onBlur:"onBlur"},features:[G([Wa,Li,{provide:Oi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:5,vars:26,consts:[["input",""],["type","checkbox",3,"focus","blur","change","checked","pBind"],[3,"pBind"],[4,"ngIf"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],["data-p-icon","minus",3,"class","pBind",4,"ngIf"],[3,"class","ngClass","pBind",4,"ngIf"],["data-p-icon","check",3,"class","pBind",4,"ngIf"],[3,"ngClass","pBind"],["data-p-icon","check",3,"pBind"],["data-p-icon","minus",3,"pBind"]],template:function(i,n){if(i&1){let r=F();g(0,"input",1,0),M("focus",function(d){return h(r),b(n.onInputFocus(d))})("blur",function(d){return h(r),b(n.onInputBlur(d))})("change",function(d){return h(r),b(n.handleChange(d))}),f(),g(2,"div",2),p(3,$a,3,2,"ng-container",3)(4,ja,1,0,null,4),f()}i&2&&(xe(n.inputStyle),u(n.cn(n.cx("input"),n.inputClass)),s("checked",n.checked)("pBind",n.ptm("input")),v("id",n.inputId)("value",n.value)("name",n.name())("tabindex",n.tabindex)("required",n.required()?"":void 0)("readonly",n.readonly?"":void 0)("disabled",n.$disabled()?"":void 0)("aria-labelledby",n.ariaLabelledBy)("aria-label",n.ariaLabel),c(2),u(n.cx("box")),s("pBind",n.ptm("box")),v("data-p",n.dataP),c(),s("ngIf",!n.checkboxIconTemplate&&!n._checkboxIconTemplate),c(),s("ngTemplateOutlet",n.checkboxIconTemplate||n._checkboxIconTemplate)("ngTemplateOutletContext",Tn(22,Va,n.checked,n.cx("icon"),n.dataP)))},dependencies:[j,et,de,pe,P,ni,vi,ge,w],encapsulation:2,changeDetection:0})}return t})(),tu=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[Fi,P,P]})}return t})();var qe=class qe{constructor(){this.utilsService=m(Bt)}confirm(o,e=!0,i){this.confirmation=o,ee.isNullOrUndefined(this.confirmation.acceptLabel)&&(this.confirmation.acceptLabel="Confirmar"),this.confirmation.rejectVisible=e,e&&ee.isNullOrUndefined(this.confirmation.rejectLabel)&&(this.confirmation.rejectLabel="Cancelar"),this.modalRefDialogConfirmacao=this.utilsService.showModal(this.dialogConfirmacaoRef,{class:"modal-md",backdrop:"static",keyboard:!1},i)}accept(){!ee.isNullOrUndefined(this.confirmation)&&!ee.isNullOrUndefined(this.confirmation.accept)&&this.confirmation.accept()}reject(){!ee.isNullOrUndefined(this.confirmation)&&!ee.isNullOrUndefined(this.confirmation.reject)&&this.confirmation.reject()}};qe.\u0275fac=function(e){return new(e||qe)},qe.\u0275prov=L({token:qe,factory:qe.\u0275fac,providedIn:"root"});var Ni=qe;var We={LF:`
`,NULL:"\0"};var mt=class t{get body(){return!this._body&&this.isBinaryBody&&(this._body=new TextDecoder().decode(this._binaryBody)),this._body||""}get binaryBody(){return!this._binaryBody&&!this.isBinaryBody&&(this._binaryBody=new TextEncoder().encode(this._body)),this._binaryBody}constructor(o){let{command:e,headers:i,body:n,binaryBody:r,escapeHeaderValues:a,skipContentLengthHeader:d}=o;this.command=e,this.headers=Object.assign({},i||{}),r?(this._binaryBody=r,this.isBinaryBody=!0):(this._body=n||"",this.isBinaryBody=!1),this.escapeHeaderValues=a||!1,this.skipContentLengthHeader=d||!1}static fromRawFrame(o,e){let i={},n=r=>r.replace(/^\s+|\s+$/g,"");for(let r of o.headers.reverse()){let a=r.indexOf(":"),d=n(r[0]),y=n(r[1]);e&&o.command!=="CONNECT"&&o.command!=="CONNECTED"&&(y=t.hdrValueUnEscape(y)),i[d]=y}return new t({command:o.command,headers:i,binaryBody:o.binaryBody,escapeHeaderValues:e})}toString(){return this.serializeCmdAndHeaders()}serialize(){let o=this.serializeCmdAndHeaders();return this.isBinaryBody?t.toUnit8Array(o,this._binaryBody).buffer:o+this._body+We.NULL}serializeCmdAndHeaders(){let o=[this.command];this.skipContentLengthHeader&&delete this.headers["content-length"];for(let e of Object.keys(this.headers||{})){let i=this.headers[e];this.escapeHeaderValues&&this.command!=="CONNECT"&&this.command!=="CONNECTED"?o.push(`${e}:${t.hdrValueEscape(`${i}`)}`):o.push(`${e}:${i}`)}return(this.isBinaryBody||!this.isBodyEmpty()&&!this.skipContentLengthHeader)&&o.push(`content-length:${this.bodyLength()}`),o.join(We.LF)+We.LF+We.LF}isBodyEmpty(){return this.bodyLength()===0}bodyLength(){let o=this.binaryBody;return o?o.length:0}static sizeOfUTF8(o){return o?new TextEncoder().encode(o).length:0}static toUnit8Array(o,e){let i=new TextEncoder().encode(o),n=new Uint8Array([0]),r=new Uint8Array(i.length+e.length+n.length);return r.set(i),r.set(e,i.length),r.set(n,i.length+e.length),r}static marshall(o){return new t(o).serialize()}static hdrValueEscape(o){return o.replace(/\\/g,"\\\\").replace(/\r/g,"\\r").replace(/\n/g,"\\n").replace(/:/g,"\\c")}static hdrValueUnEscape(o){return o.replace(/\\r/g,"\r").replace(/\\n/g,`
`).replace(/\\c/g,":").replace(/\\\\/g,"\\")}};var At=class{constructor(o,e){this.onFrame=o,this.onIncomingPing=e,this._encoder=new TextEncoder,this._decoder=new TextDecoder,this._token=[],this._initState()}parseChunk(o,e=!1){let i;if(typeof o=="string"?i=this._encoder.encode(o):i=new Uint8Array(o),e&&i[i.length-1]!==0){let n=new Uint8Array(i.length+1);n.set(i,0),n[i.length]=0,i=n}for(let n=0;n<i.length;n++){let r=i[n];this._onByte(r)}}_collectFrame(o){if(o!==0&&o!==13){if(o===10){this.onIncomingPing();return}this._onByte=this._collectCommand,this._reinjectByte(o)}}_collectCommand(o){if(o!==13){if(o===10){this._results.command=this._consumeTokenAsUTF8(),this._onByte=this._collectHeaders;return}this._consumeByte(o)}}_collectHeaders(o){if(o!==13){if(o===10){this._setupCollectBody();return}this._onByte=this._collectHeaderKey,this._reinjectByte(o)}}_reinjectByte(o){this._onByte(o)}_collectHeaderKey(o){if(o===58){this._headerKey=this._consumeTokenAsUTF8(),this._onByte=this._collectHeaderValue;return}this._consumeByte(o)}_collectHeaderValue(o){if(o!==13){if(o===10){this._results.headers.push([this._headerKey,this._consumeTokenAsUTF8()]),this._headerKey=void 0,this._onByte=this._collectHeaders;return}this._consumeByte(o)}}_setupCollectBody(){let o=this._results.headers.filter(e=>e[0]==="content-length")[0];o?(this._bodyBytesRemaining=parseInt(o[1],10),this._onByte=this._collectBodyFixedSize):this._onByte=this._collectBodyNullTerminated}_collectBodyNullTerminated(o){if(o===0){this._retrievedBody();return}this._consumeByte(o)}_collectBodyFixedSize(o){if(this._bodyBytesRemaining--===0){this._retrievedBody();return}this._consumeByte(o)}_retrievedBody(){this._results.binaryBody=this._consumeTokenAsRaw();try{this.onFrame(this._results)}catch(o){console.log("Ignoring an exception thrown by a frame handler. Original exception: ",o)}this._initState()}_consumeByte(o){this._token.push(o)}_consumeTokenAsUTF8(){return this._decoder.decode(this._consumeTokenAsRaw())}_consumeTokenAsRaw(){let o=new Uint8Array(this._token);return this._token=[],o}_initState(){this._results={command:void 0,headers:[],binaryBody:void 0},this._token=[],this._headerKey=void 0,this._onByte=this._collectFrame}};var Te=(function(t){return t[t.CONNECTING=0]="CONNECTING",t[t.OPEN=1]="OPEN",t[t.CLOSING=2]="CLOSING",t[t.CLOSED=3]="CLOSED",t})(Te||{}),fe=(function(t){return t[t.ACTIVE=0]="ACTIVE",t[t.DEACTIVATING=1]="DEACTIVATING",t[t.INACTIVE=2]="INACTIVE",t})(fe||{});var X=class{constructor(o){this.versions=o}supportedVersions(){return this.versions.join(",")}protocolVersions(){return this.versions.map(o=>`v${o.replace(".","")}.stomp`)}};X.V1_0="1.0";X.V1_1="1.1";X.V1_2="1.2";X.default=new X([X.V1_2,X.V1_1,X.V1_0]);function Vi(t,o){t.terminate=function(){let e=()=>{};this.onerror=e,this.onmessage=e,this.onopen=e;let i=new Date,n=Math.random().toString().substring(2,8),r=this.onclose;this.onclose=a=>{let d=new Date().getTime()-i.getTime();o(`Discarded socket (#${n})  closed after ${d}ms, with code/reason: ${a.code}/${a.reason}`)},this.close(),r?.call(t,{code:4001,reason:`Quick discarding socket (#${n}) without waiting for the shutdown sequence.`,wasClean:!1})}}var Rt=class{get connectedVersion(){return this._connectedVersion}get connected(){return this._connected}constructor(o,e,i){this._client=o,this._webSocket=e,this._connected=!1,this._serverFrameHandlers={CONNECTED:n=>{this.debug(`connected to server ${n.headers.server}`),this._connected=!0,this._connectedVersion=n.headers.version,this._connectedVersion===X.V1_2&&(this._escapeHeaderValues=!0),this._setupHeartbeat(n.headers),this.onConnect(n)},MESSAGE:n=>{let r=n.headers.subscription,a=this._subscriptions[r]||this.onUnhandledMessage,d=n,y=this,I=this._connectedVersion===X.V1_2?d.headers.ack:d.headers["message-id"];d.ack=(k={})=>y.ack(I,r,k),d.nack=(k={})=>y.nack(I,r,k),a(d)},RECEIPT:n=>{let r=this._receiptWatchers[n.headers["receipt-id"]];r?(r(n),delete this._receiptWatchers[n.headers["receipt-id"]]):this.onUnhandledReceipt(n)},ERROR:n=>{this.onStompError(n)}},this._counter=0,this._subscriptions={},this._receiptWatchers={},this._partialData="",this._escapeHeaderValues=!1,this._lastServerActivityTS=Date.now(),this.debug=i.debug,this.stompVersions=i.stompVersions,this.connectHeaders=i.connectHeaders,this.disconnectHeaders=i.disconnectHeaders,this.heartbeatIncoming=i.heartbeatIncoming,this.heartbeatOutgoing=i.heartbeatOutgoing,this.splitLargeFrames=i.splitLargeFrames,this.maxWebSocketChunkSize=i.maxWebSocketChunkSize,this.forceBinaryWSFrames=i.forceBinaryWSFrames,this.logRawCommunication=i.logRawCommunication,this.appendMissingNULLonIncoming=i.appendMissingNULLonIncoming,this.discardWebsocketOnCommFailure=i.discardWebsocketOnCommFailure,this.onConnect=i.onConnect,this.onDisconnect=i.onDisconnect,this.onStompError=i.onStompError,this.onWebSocketClose=i.onWebSocketClose,this.onWebSocketError=i.onWebSocketError,this.onUnhandledMessage=i.onUnhandledMessage,this.onUnhandledReceipt=i.onUnhandledReceipt,this.onUnhandledFrame=i.onUnhandledFrame}start(){let o=new At(e=>{let i=mt.fromRawFrame(e,this._escapeHeaderValues);this.logRawCommunication||this.debug(`<<< ${i}`),(this._serverFrameHandlers[i.command]||this.onUnhandledFrame)(i)},()=>{this.debug("<<< PONG")});this._webSocket.onmessage=e=>{if(this.debug("Received data"),this._lastServerActivityTS=Date.now(),this.logRawCommunication){let i=e.data instanceof ArrayBuffer?new TextDecoder().decode(e.data):e.data;this.debug(`<<< ${i}`)}o.parseChunk(e.data,this.appendMissingNULLonIncoming)},this._webSocket.onclose=e=>{this.debug(`Connection closed to ${this._webSocket.url}`),this._cleanUp(),this.onWebSocketClose(e)},this._webSocket.onerror=e=>{this.onWebSocketError(e)},this._webSocket.onopen=()=>{let e=Object.assign({},this.connectHeaders);this.debug("Web Socket Opened..."),e["accept-version"]=this.stompVersions.supportedVersions(),e["heart-beat"]=[this.heartbeatOutgoing,this.heartbeatIncoming].join(","),this._transmit({command:"CONNECT",headers:e})}}_setupHeartbeat(o){if(o.version!==X.V1_1&&o.version!==X.V1_2||!o["heart-beat"])return;let[e,i]=o["heart-beat"].split(",").map(n=>parseInt(n,10));if(this.heartbeatOutgoing!==0&&i!==0){let n=Math.max(this.heartbeatOutgoing,i);this.debug(`send PING every ${n}ms`),this._pinger=setInterval(()=>{this._webSocket.readyState===Te.OPEN&&(this._webSocket.send(We.LF),this.debug(">>> PING"))},n)}if(this.heartbeatIncoming!==0&&e!==0){let n=Math.max(this.heartbeatIncoming,e);this.debug(`check PONG every ${n}ms`),this._ponger=setInterval(()=>{let r=Date.now()-this._lastServerActivityTS;r>n*2&&(this.debug(`did not receive server activity for the last ${r}ms`),this._closeOrDiscardWebsocket())},n)}}_closeOrDiscardWebsocket(){this.discardWebsocketOnCommFailure?(this.debug("Discarding websocket, the underlying socket may linger for a while"),this.discardWebsocket()):(this.debug("Issuing close on the websocket"),this._closeWebsocket())}forceDisconnect(){this._webSocket&&(this._webSocket.readyState===Te.CONNECTING||this._webSocket.readyState===Te.OPEN)&&this._closeOrDiscardWebsocket()}_closeWebsocket(){this._webSocket.onmessage=()=>{},this._webSocket.close()}discardWebsocket(){typeof this._webSocket.terminate!="function"&&Vi(this._webSocket,o=>this.debug(o)),this._webSocket.terminate()}_transmit(o){let{command:e,headers:i,body:n,binaryBody:r,skipContentLengthHeader:a}=o,d=new mt({command:e,headers:i,body:n,binaryBody:r,escapeHeaderValues:this._escapeHeaderValues,skipContentLengthHeader:a}),y=d.serialize();if(this.logRawCommunication?this.debug(`>>> ${y}`):this.debug(`>>> ${d}`),this.forceBinaryWSFrames&&typeof y=="string"&&(y=new TextEncoder().encode(y)),typeof y!="string"||!this.splitLargeFrames)this._webSocket.send(y);else{let I=y;for(;I.length>0;){let k=I.substring(0,this.maxWebSocketChunkSize);I=I.substring(this.maxWebSocketChunkSize),this._webSocket.send(k),this.debug(`chunk sent = ${k.length}, remaining = ${I.length}`)}}}dispose(){if(this.connected)try{let o=Object.assign({},this.disconnectHeaders);o.receipt||(o.receipt=`close-${this._counter++}`),this.watchForReceipt(o.receipt,e=>{this._closeWebsocket(),this._cleanUp(),this.onDisconnect(e)}),this._transmit({command:"DISCONNECT",headers:o})}catch(o){this.debug(`Ignoring error during disconnect ${o}`)}else(this._webSocket.readyState===Te.CONNECTING||this._webSocket.readyState===Te.OPEN)&&this._closeWebsocket()}_cleanUp(){this._connected=!1,this._pinger&&(clearInterval(this._pinger),this._pinger=void 0),this._ponger&&(clearInterval(this._ponger),this._ponger=void 0)}publish(o){let{destination:e,headers:i,body:n,binaryBody:r,skipContentLengthHeader:a}=o,d=Object.assign({destination:e},i);this._transmit({command:"SEND",headers:d,body:n,binaryBody:r,skipContentLengthHeader:a})}watchForReceipt(o,e){this._receiptWatchers[o]=e}subscribe(o,e,i={}){i=Object.assign({},i),i.id||(i.id=`sub-${this._counter++}`),i.destination=o,this._subscriptions[i.id]=e,this._transmit({command:"SUBSCRIBE",headers:i});let n=this;return{id:i.id,unsubscribe(r){return n.unsubscribe(i.id,r)}}}unsubscribe(o,e={}){e=Object.assign({},e),delete this._subscriptions[o],e.id=o,this._transmit({command:"UNSUBSCRIBE",headers:e})}begin(o){let e=o||`tx-${this._counter++}`;this._transmit({command:"BEGIN",headers:{transaction:e}});let i=this;return{id:e,commit(){i.commit(e)},abort(){i.abort(e)}}}commit(o){this._transmit({command:"COMMIT",headers:{transaction:o}})}abort(o){this._transmit({command:"ABORT",headers:{transaction:o}})}ack(o,e,i={}){i=Object.assign({},i),this._connectedVersion===X.V1_2?i.id=o:i["message-id"]=o,i.subscription=e,this._transmit({command:"ACK",headers:i})}nack(o,e,i={}){return i=Object.assign({},i),this._connectedVersion===X.V1_2?i.id=o:i["message-id"]=o,i.subscription=e,this._transmit({command:"NACK",headers:i})}};var zt=class{get webSocket(){return this._stompHandler?._webSocket}get disconnectHeaders(){return this._disconnectHeaders}set disconnectHeaders(o){this._disconnectHeaders=o,this._stompHandler&&(this._stompHandler.disconnectHeaders=this._disconnectHeaders)}get connected(){return!!this._stompHandler&&this._stompHandler.connected}get connectedVersion(){return this._stompHandler?this._stompHandler.connectedVersion:void 0}get active(){return this.state===fe.ACTIVE}_changeState(o){this.state=o,this.onChangeState(o)}constructor(o={}){this.stompVersions=X.default,this.connectionTimeout=0,this.reconnectDelay=5e3,this.heartbeatIncoming=1e4,this.heartbeatOutgoing=1e4,this.splitLargeFrames=!1,this.maxWebSocketChunkSize=8*1024,this.forceBinaryWSFrames=!1,this.appendMissingNULLonIncoming=!1,this.discardWebsocketOnCommFailure=!1,this.state=fe.INACTIVE;let e=()=>{};this.debug=e,this.beforeConnect=e,this.onConnect=e,this.onDisconnect=e,this.onUnhandledMessage=e,this.onUnhandledReceipt=e,this.onUnhandledFrame=e,this.onStompError=e,this.onWebSocketClose=e,this.onWebSocketError=e,this.logRawCommunication=!1,this.onChangeState=e,this.connectHeaders={},this._disconnectHeaders={},this.configure(o)}configure(o){Object.assign(this,o)}activate(){let o=()=>{if(this.active){this.debug("Already ACTIVE, ignoring request to activate");return}this._changeState(fe.ACTIVE),this._connect()};this.state===fe.DEACTIVATING?(this.debug("Waiting for deactivation to finish before activating"),this.deactivate().then(()=>{o()})):o()}_connect(){return Ee(this,null,function*(){if(yield this.beforeConnect(),this._stompHandler){this.debug("There is already a stompHandler, skipping the call to connect");return}if(!this.active){this.debug("Client has been marked inactive, will not attempt to connect");return}this.connectionTimeout>0&&(this._connectionWatcher&&clearTimeout(this._connectionWatcher),this._connectionWatcher=setTimeout(()=>{this.connected||(this.debug(`Connection not established in ${this.connectionTimeout}ms, closing socket`),this.forceDisconnect())},this.connectionTimeout)),this.debug("Opening Web Socket...");let o=this._createWebSocket();this._stompHandler=new Rt(this,o,{debug:this.debug,stompVersions:this.stompVersions,connectHeaders:this.connectHeaders,disconnectHeaders:this._disconnectHeaders,heartbeatIncoming:this.heartbeatIncoming,heartbeatOutgoing:this.heartbeatOutgoing,splitLargeFrames:this.splitLargeFrames,maxWebSocketChunkSize:this.maxWebSocketChunkSize,forceBinaryWSFrames:this.forceBinaryWSFrames,logRawCommunication:this.logRawCommunication,appendMissingNULLonIncoming:this.appendMissingNULLonIncoming,discardWebsocketOnCommFailure:this.discardWebsocketOnCommFailure,onConnect:e=>{if(this._connectionWatcher&&(clearTimeout(this._connectionWatcher),this._connectionWatcher=void 0),!this.active){this.debug("STOMP got connected while deactivate was issued, will disconnect now"),this._disposeStompHandler();return}this.onConnect(e)},onDisconnect:e=>{this.onDisconnect(e)},onStompError:e=>{this.onStompError(e)},onWebSocketClose:e=>{this._stompHandler=void 0,this.state===fe.DEACTIVATING&&this._changeState(fe.INACTIVE),this.onWebSocketClose(e),this.active&&this._schedule_reconnect()},onWebSocketError:e=>{this.onWebSocketError(e)},onUnhandledMessage:e=>{this.onUnhandledMessage(e)},onUnhandledReceipt:e=>{this.onUnhandledReceipt(e)},onUnhandledFrame:e=>{this.onUnhandledFrame(e)}}),this._stompHandler.start()})}_createWebSocket(){let o;if(this.webSocketFactory)o=this.webSocketFactory();else if(this.brokerURL)o=new WebSocket(this.brokerURL,this.stompVersions.protocolVersions());else throw new Error("Either brokerURL or webSocketFactory must be provided");return o.binaryType="arraybuffer",o}_schedule_reconnect(){this.reconnectDelay>0&&(this.debug(`STOMP: scheduling reconnection in ${this.reconnectDelay}ms`),this._reconnector=setTimeout(()=>{this._connect()},this.reconnectDelay))}deactivate(){return Ee(this,arguments,function*(o={}){let e=o.force||!1,i=this.active,n;if(this.state===fe.INACTIVE)return this.debug("Already INACTIVE, nothing more to do"),Promise.resolve();if(this._changeState(fe.DEACTIVATING),this._reconnector&&(clearTimeout(this._reconnector),this._reconnector=void 0),this._stompHandler&&this.webSocket.readyState!==Te.CLOSED){let r=this._stompHandler.onWebSocketClose;n=new Promise((a,d)=>{this._stompHandler.onWebSocketClose=y=>{r(y),a()}})}else return this._changeState(fe.INACTIVE),Promise.resolve();return e?this._stompHandler?.discardWebsocket():i&&this._disposeStompHandler(),n})}forceDisconnect(){this._stompHandler&&this._stompHandler.forceDisconnect()}_disposeStompHandler(){this._stompHandler&&this._stompHandler.dispose()}publish(o){this._checkConnection(),this._stompHandler.publish(o)}_checkConnection(){if(!this.connected)throw new TypeError("There is no underlying STOMP connection")}watchForReceipt(o,e){this._checkConnection(),this._stompHandler.watchForReceipt(o,e)}subscribe(o,e,i={}){return this._checkConnection(),this._stompHandler.subscribe(o,e,i)}unsubscribe(o,e={}){this._checkConnection(),this._stompHandler.unsubscribe(o,e)}begin(o){return this._checkConnection(),this._stompHandler.begin(o)}commit(o){this._checkConnection(),this._stompHandler.commit(o)}abort(o){this._checkConnection(),this._stompHandler.abort(o)}ack(o,e,i={}){this._checkConnection(),this._stompHandler.ack(o,e,i)}nack(o,e,i={}){this._checkConnection(),this._stompHandler.nack(o,e,i)}};var ne=(function(t){return t[t.CONNECTING=0]="CONNECTING",t[t.OPEN=1]="OPEN",t[t.CLOSING=2]="CLOSING",t[t.CLOSED=3]="CLOSED",t})(ne||{});var Ht=class{get stompClient(){return this._stompClient}constructor(o){this._queuedMessages=[];let e=o||new zt;this._stompClient=e;let i=()=>{};this._beforeConnect=i,this._correlateErrors=()=>{},this._debug=i,this._connectionStatePre$=new Fe(ne.CLOSED),this._connectedPre$=this._connectionStatePre$.pipe(ct(n=>n===ne.OPEN)),this.connectionState$=new Fe(ne.CLOSED),this.connected$=this.connectionState$.pipe(ct(n=>n===ne.OPEN)),this.connected$.subscribe(()=>{this._sendQueuedMessages()}),this._serverHeadersBehaviourSubject$=new Fe(null),this.serverHeaders$=this._serverHeadersBehaviourSubject$.pipe(ct(n=>n!==null)),this.stompErrors$=new Be,this.unhandledMessage$=new Be,this.unhandledReceipts$=new Be,this.unhandledFrame$=new Be,this.webSocketErrors$=new Be}configure(o){let e=Object.assign({},o);e.beforeConnect&&(this._beforeConnect=e.beforeConnect,delete e.beforeConnect),e.correlateErrors&&(this._correlateErrors=e.correlateErrors,delete e.correlateErrors),this._stompClient.configure(e),e.debug&&(this._debug=e.debug)}activate(){this._stompClient.configure({beforeConnect:()=>Ee(this,null,function*(){this._changeState(ne.CONNECTING),yield this._beforeConnect(this)}),onConnect:o=>{this._serverHeadersBehaviourSubject$.next(o.headers),this._changeState(ne.OPEN)},onStompError:o=>{this.stompErrors$.next(o)},onWebSocketClose:()=>{this._changeState(ne.CLOSED)},onUnhandledMessage:o=>{this.unhandledMessage$.next(o)},onUnhandledReceipt:o=>{this.unhandledReceipts$.next(o)},onUnhandledFrame:o=>{this.unhandledFrame$.next(o)},onWebSocketError:o=>{this.webSocketErrors$.next(o)}}),this._stompClient.activate()}deactivate(){return Ee(this,arguments,function*(o={}){this._changeState(ne.CLOSING),yield this._stompClient.deactivate(o),this._changeState(ne.CLOSED)})}connected(){return this.connectionState$.getValue()===ne.OPEN}get active(){return this.stompClient.active}publish(o){let e=o.retryIfDisconnected==null?!0:o.retryIfDisconnected;if(this.connected())this._stompClient.publish(o);else if(e)this._debug("Not connected, queueing"),this._queuedMessages.push(o);else throw new Error("Cannot publish while broker is not connected")}_sendQueuedMessages(){let o=this._queuedMessages;if(this._queuedMessages=[],o.length!==0){this._debug(`Will try sending  ${o.length} queued message(s)`);for(let e of o)this._debug(`Attempting to send ${e}`),this.publish(e)}}watch(o,e={}){let i={subHeaders:{},unsubHeaders:{},subscribeOnlyOnce:!1},n;return typeof o=="string"?n=Object.assign({},i,{destination:o,subHeaders:e}):n=Object.assign({},i,o),this._debug(`Request to subscribe ${n.destination}`),pn.create(a=>{let d,y,I=this._connectedPre$;n.subscribeOnlyOnce&&(I=I.pipe(bn(1)));let k=this.stompErrors$.subscribe(N=>{this._correlateErrors(N)===n.destination&&a.error(N)});return y=I.subscribe(()=>{this._debug(`Will subscribe to ${n.destination}`);let N=n.subHeaders;typeof N=="function"&&(N=N()),d=this._stompClient.subscribe(n.destination,be=>{a.next(be)},N)}),()=>{if(this._debug(`Stop watching connection state (for ${n.destination})`),y.unsubscribe(),k.unsubscribe(),this.connected()){this._debug(`Will unsubscribe from ${n.destination} at Stomp`);let N=n.unsubHeaders;typeof N=="function"&&(N=N()),d.unsubscribe(N)}else this._debug(`Stomp not connected, no need to unsubscribe from ${n.destination} at Stomp`)}}).pipe(gn())}watchForReceipt(o,e){this._stompClient.watchForReceipt(o,e)}asyncReceipt(o){return mn(this.unhandledReceipts$.pipe(ct(e=>e.headers["receipt-id"]===o)))}_changeState(o){this._connectionStatePre$.next(o),this.connectionState$.next(o)}};var Qe=class Qe extends Ht{constructor(){super()}};Qe.\u0275fac=function(e){return new(e||Qe)},Qe.\u0275prov=L({token:Qe,factory:Qe.\u0275fac,providedIn:"root"});var $t=Qe;var sn={brokerURL:`${tt.websocketURL}/comprasnet-websocket/socket/websocket`,connectHeaders:{Authorization:""},heartbeatIncoming:0,heartbeatOutgoing:2e4,reconnectDelay:0,debug:t=>{console.log(new Date,t)}};var lt=class{constructor(o,e){this.datahoraSituacao=o,this.conectado=e}};var Qa=5e3,Ke=class Ke{constructor(){this.rxStompService=m($t);this.authService=m(qn);this.notificationService=m(Et);this.webSocketHabilitado=!1;this.erroInscricaoCompra=!1;this.conectadoSubject=new Fe(new lt(void 0,!1));this.erroSubject=new Fe(void 0);this.dataHoraPrimeiraConexao=null;this.tempoMilisegundosDesconectadoParaAvisarUsuario=6e4;this.dataHoraConectado=null;this.dataHoraDesconectado=null;this.dataHoraControleAvisoUsuario=null;this.erroRegistrado=!1;this.reconectado$=new Be;this.controleConexaoWebSocket$=this.conectadoSubject.asObservable(),this.erroWebSocket$=this.erroSubject.asObservable(),this.rxStompService.connectionState$.subscribe(o=>{console.log("Estado websocket: ",ne[o]),o===ne.OPEN?this.aoConectar():o===ne.CLOSED&&this.aoDesconectarOuFalharNaConexao()}),this.rxStompService.stompErrors$.subscribe(o=>{let e=o.headers.message;this.erroRegistrado=!0,this.erroSubject.next(e)})}aoDesconectarOuFalharNaConexao(){this.dataHoraPrimeiraConexao&&(this.tentarReestabelecerConexao(),this.dataHoraDesconectado===null&&(this.dataHoraConectado=null,this.dataHoraDesconectado=new Date().getTime()),this.dataHoraControleAvisoUsuario===null?this.dataHoraControleAvisoUsuario=new Date().getTime():this.dataHoraControleAvisoUsuario!==null&&new Date().getTime()-this.dataHoraControleAvisoUsuario>this.tempoMilisegundosDesconectadoParaAvisarUsuario&&(this.notificationService.showError("Sistema desconectado - aguarde o restabelecimento da conex\xE3o ou atualize a p\xE1gina"),this.dataHoraControleAvisoUsuario=new Date().getTime()),this.conectadoSubject.next(new lt(this.dataHoraDesconectado,!1)))}tentarReestabelecerConexao(){this.authService.isAutenticado()?this.tentarReconectarPeriodicamente():this.authService.retoken()}tentarReconectarPeriodicamente(){this.reconexao$||(this.reconexao$=hn(0,Qa).pipe(fn(this.reconectado$),_n(()=>this.reconectar())).subscribe())}reconectar(){this.desconectado()&&this.conectar()}conectar(){this.rxStompService.configure(this.obterConfiguracoesComTokenAtualizado()),this.rxStompService.activate(),this.dataHoraPrimeiraConexao||(this.dataHoraPrimeiraConexao=new Date)}aoConectar(){this.dataHoraConectado=new Date().getTime(),this.dataHoraDesconectado=null,this.dataHoraControleAvisoUsuario=null,this.reconexao$=null,this.erroRegistrado=!1,this.reconectado$.next(),this.conectadoSubject.next(new lt(this.dataHoraConectado,!0))}seInscreverEmTopicoOuFila(o){return this.rxStompService.watch(o)}desconectar(){this.rxStompService.deactivate()}desconectado(){return this.rxStompService.connectionState$.value===ne.CLOSED}conectado(){return this.rxStompService.connected()}ocorreuAlgumErroConexao(){return this.erroRegistrado}ocorreuAlgumErroInscricaoTopicoCompra(){return this.erroInscricaoCompra}inscritoNoTopicoCompra(){return this.conectado()&&!this.ocorreuAlgumErroConexao()&&!this.ocorreuAlgumErroInscricaoTopicoCompra()}obterMensagemSituacaoConexao(){return this.conectado()?this.conectadoEInscritoNosTopicos()?"Sistema conectado":"Usu\xE1rio sem permiss\xE3o para receber atualiza\xE7\xF5es da compra - verifique sua permiss\xE3o de acesso a essa compra":"Sistema desconectado - aguarde o restabelecimento da conex\xE3o ou atualize a p\xE1gina"}conectadoEInscritoNosTopicos(){return this.conectado()&&this.inscritoNoTopicoCompra()}obterConfiguracoesComTokenAtualizado(){return Object.assign({},sn,{beforeConnect:()=>{this.atualizarHeaders()}})}atualizarHeaders(){let o=Object.assign({},sn,{connectHeaders:{Authorization:this.authService.accessToken}});this.rxStompService.configure(o)}};Ke.\u0275fac=function(e){return new(e||Ke)},Ke.\u0275prov=L({token:Ke,factory:Ke.\u0275fac,providedIn:"root"});var Ai=Ke;var Oe=(function(t){return t[t.State=0]="State",t[t.Transition=1]="Transition",t[t.Sequence=2]="Sequence",t[t.Group=3]="Group",t[t.Animate=4]="Animate",t[t.Keyframes=5]="Keyframes",t[t.Style=6]="Style",t[t.Trigger=7]="Trigger",t[t.Reference=8]="Reference",t[t.AnimateChild=9]="AnimateChild",t[t.AnimateRef=10]="AnimateRef",t[t.Query=11]="Query",t[t.Stagger=12]="Stagger",t})(Oe||{}),nm="*";function im(t,o){return{type:Oe.Trigger,name:t,definitions:o,options:{}}}function om(t,o=null){return{type:Oe.Animate,styles:o,timings:t}}function rm(t,o=null){return{type:Oe.Sequence,steps:t,options:o}}function am(t){return{type:Oe.Style,styles:t,offset:null}}function sm(t,o,e){return{type:Oe.State,name:t,styles:o,options:e}}function lm(t){return{type:Oe.Keyframes,steps:t}}function cm(t,o,e=null){return{type:Oe.Transition,expr:t,animation:o,options:e}}var Ri=class{_onDoneFns=[];_onStartFns=[];_onDestroyFns=[];_originalOnDoneFns=[];_originalOnStartFns=[];_started=!1;_destroyed=!1;_finished=!1;_position=0;parentPlayer=null;totalTime;constructor(o=0,e=0){this.totalTime=o+e}_onFinish(){this._finished||(this._finished=!0,this._onDoneFns.forEach(o=>o()),this._onDoneFns=[])}onStart(o){this._originalOnStartFns.push(o),this._onStartFns.push(o)}onDone(o){this._originalOnDoneFns.push(o),this._onDoneFns.push(o)}onDestroy(o){this._onDestroyFns.push(o)}hasStarted(){return this._started}init(){}play(){this.hasStarted()||(this._onStart(),this.triggerMicrotask()),this._started=!0}triggerMicrotask(){queueMicrotask(()=>this._onFinish())}_onStart(){this._onStartFns.forEach(o=>o()),this._onStartFns=[]}pause(){}restart(){}finish(){this._onFinish()}destroy(){this._destroyed||(this._destroyed=!0,this.hasStarted()||this._onStart(),this.finish(),this._onDestroyFns.forEach(o=>o()),this._onDestroyFns=[])}reset(){this._started=!1,this._finished=!1,this._onStartFns=this._originalOnStartFns,this._onDoneFns=this._originalOnDoneFns}setPosition(o){this._position=this.totalTime?o*this.totalTime:1}getPosition(){return this.totalTime?this._position/this.totalTime:1}triggerCallback(o){let e=o=="start"?this._onStartFns:this._onDoneFns;e.forEach(i=>i()),e.length=0}},zi=class{_onDoneFns=[];_onStartFns=[];_finished=!1;_started=!1;_destroyed=!1;_onDestroyFns=[];parentPlayer=null;totalTime=0;players;constructor(o){this.players=o;let e=0,i=0,n=0,r=this.players.length;r==0?queueMicrotask(()=>this._onFinish()):this.players.forEach(a=>{a.onDone(()=>{++e==r&&this._onFinish()}),a.onDestroy(()=>{++i==r&&this._onDestroy()}),a.onStart(()=>{++n==r&&this._onStart()})}),this.totalTime=this.players.reduce((a,d)=>Math.max(a,d.totalTime),0)}_onFinish(){this._finished||(this._finished=!0,this._onDoneFns.forEach(o=>o()),this._onDoneFns=[])}init(){this.players.forEach(o=>o.init())}onStart(o){this._onStartFns.push(o)}_onStart(){this.hasStarted()||(this._started=!0,this._onStartFns.forEach(o=>o()),this._onStartFns=[])}onDone(o){this._onDoneFns.push(o)}onDestroy(o){this._onDestroyFns.push(o)}hasStarted(){return this._started}play(){this.parentPlayer||this.init(),this._onStart(),this.players.forEach(o=>o.play())}pause(){this.players.forEach(o=>o.pause())}restart(){this.players.forEach(o=>o.restart())}finish(){this._onFinish(),this.players.forEach(o=>o.finish())}destroy(){this._onDestroy()}_onDestroy(){this._destroyed||(this._destroyed=!0,this._onFinish(),this.players.forEach(o=>o.destroy()),this._onDestroyFns.forEach(o=>o()),this._onDestroyFns=[])}reset(){this.players.forEach(o=>o.reset()),this._destroyed=!1,this._finished=!1,this._started=!1}setPosition(o){let e=o*this.totalTime;this.players.forEach(i=>{let n=i.totalTime?Math.min(1,e/i.totalTime):1;i.setPosition(n)})}getPosition(){let o=this.players.reduce((e,i)=>e===null||i.totalTime>e.totalTime?i:e,null);return o!=null?o.getPosition():0}beforeDestroy(){this.players.forEach(o=>{o.beforeDestroy&&o.beforeDestroy()})}triggerCallback(o){let e=o=="start"?this._onStartFns:this._onDoneFns;e.forEach(i=>i()),e.length=0}},dm="!";var U=class{};U.CATEGORIA_FORNECEDOR="fornecedor",U.CATEGORIA_GOVERNO="governo",U.CATEGORIA_PUBLICO="publico",U.ACAO_ACEITA_TERMOS_PARTICIPACAO="aceita_termos_participacao",U.ACAO_DESISTE_TERMOS_PARTICIPACAO="desiste_termos_participacao",U.ACAO_NOVA_PROPOSTA="nova_proposta",U.ACAO_ALTERAR_PROPOSTA="alterar_proposta",U.ACAO_EXCLUIR_PROPOSTA="excluir_proposta",U.ACAO_ENVIAR_LANCE="enviar_lance",U.ACAO_ENVIAR_DESISTENCIA_DESEMPATE="enviar_desistencia_desempate",U.ACAO_REAFIRMAR_VALOR="reafirmar_valor",U.ACAO_EXCLUIR_LANCE="excluir_lance",U.ACAO_EXCLUIR_MELHOR_LANCE_FORNECEDOR="excluir_melhor_lance_fornecedor",U.ACAO_DESCLASSIFICAR_PROPOSTA_FORNECEDOR="desclassificar_proposta_fornecedor",U.ACAO_MANTER_APELIDO_ITEM="manter_apelido_item",U.ACAO_EXCLUIR_LANCE_POR_VALOR="excluir_lance_por_valor",U.ACAO_CHAT_ABRIR="chat_abrir",U.ACAO_CHAT_FECHAR="chat_fechar",U.ACAO_RECARREGAR_SISTEMA="recarregar_sistema";var Ze=class Ze{constructor(){this.faseExternaAtualizacoesService=m(Wn);this.rds=m(Ft);this.eventoCategoria="";if(!ee.isNullOrUndefined(this.rds))switch(this.rds.get("expectedRole")){case"F":this.eventoCategoria=U.CATEGORIA_FORNECEDOR;break;case"G":this.eventoCategoria=U.CATEGORIA_GOVERNO;break;default:this.eventoCategoria=U.CATEGORIA_PUBLICO;break}}trackEvent(o){let e="",i="";ee.isNullOrUndefined(this.faseExternaAtualizacoesService.compra)?i=o:(i=`${this.faseExternaAtualizacoesService.compra.modalidadeStrAnalytics}${o}`,e=`${this.faseExternaAtualizacoesService.compra.chaveCompra}`),dataLayer.push({event:i,event_category:this.eventoCategoria,event_label:e})}trackError(o){dataLayer.push({event:"exception",description:o})}};Ze.\u0275fac=function(e){return new(e||Ze)},Ze.\u0275prov=L({token:Ze,factory:Ze.\u0275fac,providedIn:"root"});var Hi=Ze;var $i=`
    .p-button {
        display: inline-flex;
        cursor: pointer;
        user-select: none;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        position: relative;
        color: dt('button.primary.color');
        background: dt('button.primary.background');
        border: 1px solid dt('button.primary.border.color');
        padding: dt('button.padding.y') dt('button.padding.x');
        font-size: 1rem;
        font-family: inherit;
        font-feature-settings: inherit;
        transition:
            background dt('button.transition.duration'),
            color dt('button.transition.duration'),
            border-color dt('button.transition.duration'),
            outline-color dt('button.transition.duration'),
            box-shadow dt('button.transition.duration');
        border-radius: dt('button.border.radius');
        outline-color: transparent;
        gap: dt('button.gap');
    }

    .p-button:disabled {
        cursor: default;
    }

    .p-button-icon-right {
        order: 1;
    }

    .p-button-icon-right:dir(rtl) {
        order: -1;
    }

    .p-button:not(.p-button-vertical) .p-button-icon:not(.p-button-icon-right):dir(rtl) {
        order: 1;
    }

    .p-button-icon-bottom {
        order: 2;
    }

    .p-button-icon-only {
        width: dt('button.icon.only.width');
        padding-inline-start: 0;
        padding-inline-end: 0;
        gap: 0;
    }

    .p-button-icon-only.p-button-rounded {
        border-radius: 50%;
        height: dt('button.icon.only.width');
    }

    .p-button-icon-only .p-button-label {
        visibility: hidden;
        width: 0;
    }

    .p-button-icon-only::after {
        content: "\xA0";
        visibility: hidden;
        width: 0;
    }

    .p-button-sm {
        font-size: dt('button.sm.font.size');
        padding: dt('button.sm.padding.y') dt('button.sm.padding.x');
    }

    .p-button-sm .p-button-icon {
        font-size: dt('button.sm.font.size');
    }

    .p-button-sm.p-button-icon-only {
        width: dt('button.sm.icon.only.width');
    }

    .p-button-sm.p-button-icon-only.p-button-rounded {
        height: dt('button.sm.icon.only.width');
    }

    .p-button-lg {
        font-size: dt('button.lg.font.size');
        padding: dt('button.lg.padding.y') dt('button.lg.padding.x');
    }

    .p-button-lg .p-button-icon {
        font-size: dt('button.lg.font.size');
    }

    .p-button-lg.p-button-icon-only {
        width: dt('button.lg.icon.only.width');
    }

    .p-button-lg.p-button-icon-only.p-button-rounded {
        height: dt('button.lg.icon.only.width');
    }

    .p-button-vertical {
        flex-direction: column;
    }

    .p-button-label {
        font-weight: dt('button.label.font.weight');
    }

    .p-button-fluid {
        width: 100%;
    }

    .p-button-fluid.p-button-icon-only {
        width: dt('button.icon.only.width');
    }

    .p-button:not(:disabled):hover {
        background: dt('button.primary.hover.background');
        border: 1px solid dt('button.primary.hover.border.color');
        color: dt('button.primary.hover.color');
    }

    .p-button:not(:disabled):active {
        background: dt('button.primary.active.background');
        border: 1px solid dt('button.primary.active.border.color');
        color: dt('button.primary.active.color');
    }

    .p-button:focus-visible {
        box-shadow: dt('button.primary.focus.ring.shadow');
        outline: dt('button.focus.ring.width') dt('button.focus.ring.style') dt('button.primary.focus.ring.color');
        outline-offset: dt('button.focus.ring.offset');
    }

    .p-button .p-badge {
        min-width: dt('button.badge.size');
        height: dt('button.badge.size');
        line-height: dt('button.badge.size');
    }

    .p-button-raised {
        box-shadow: dt('button.raised.shadow');
    }

    .p-button-rounded {
        border-radius: dt('button.rounded.border.radius');
    }

    .p-button-secondary {
        background: dt('button.secondary.background');
        border: 1px solid dt('button.secondary.border.color');
        color: dt('button.secondary.color');
    }

    .p-button-secondary:not(:disabled):hover {
        background: dt('button.secondary.hover.background');
        border: 1px solid dt('button.secondary.hover.border.color');
        color: dt('button.secondary.hover.color');
    }

    .p-button-secondary:not(:disabled):active {
        background: dt('button.secondary.active.background');
        border: 1px solid dt('button.secondary.active.border.color');
        color: dt('button.secondary.active.color');
    }

    .p-button-secondary:focus-visible {
        outline-color: dt('button.secondary.focus.ring.color');
        box-shadow: dt('button.secondary.focus.ring.shadow');
    }

    .p-button-success {
        background: dt('button.success.background');
        border: 1px solid dt('button.success.border.color');
        color: dt('button.success.color');
    }

    .p-button-success:not(:disabled):hover {
        background: dt('button.success.hover.background');
        border: 1px solid dt('button.success.hover.border.color');
        color: dt('button.success.hover.color');
    }

    .p-button-success:not(:disabled):active {
        background: dt('button.success.active.background');
        border: 1px solid dt('button.success.active.border.color');
        color: dt('button.success.active.color');
    }

    .p-button-success:focus-visible {
        outline-color: dt('button.success.focus.ring.color');
        box-shadow: dt('button.success.focus.ring.shadow');
    }

    .p-button-info {
        background: dt('button.info.background');
        border: 1px solid dt('button.info.border.color');
        color: dt('button.info.color');
    }

    .p-button-info:not(:disabled):hover {
        background: dt('button.info.hover.background');
        border: 1px solid dt('button.info.hover.border.color');
        color: dt('button.info.hover.color');
    }

    .p-button-info:not(:disabled):active {
        background: dt('button.info.active.background');
        border: 1px solid dt('button.info.active.border.color');
        color: dt('button.info.active.color');
    }

    .p-button-info:focus-visible {
        outline-color: dt('button.info.focus.ring.color');
        box-shadow: dt('button.info.focus.ring.shadow');
    }

    .p-button-warn {
        background: dt('button.warn.background');
        border: 1px solid dt('button.warn.border.color');
        color: dt('button.warn.color');
    }

    .p-button-warn:not(:disabled):hover {
        background: dt('button.warn.hover.background');
        border: 1px solid dt('button.warn.hover.border.color');
        color: dt('button.warn.hover.color');
    }

    .p-button-warn:not(:disabled):active {
        background: dt('button.warn.active.background');
        border: 1px solid dt('button.warn.active.border.color');
        color: dt('button.warn.active.color');
    }

    .p-button-warn:focus-visible {
        outline-color: dt('button.warn.focus.ring.color');
        box-shadow: dt('button.warn.focus.ring.shadow');
    }

    .p-button-help {
        background: dt('button.help.background');
        border: 1px solid dt('button.help.border.color');
        color: dt('button.help.color');
    }

    .p-button-help:not(:disabled):hover {
        background: dt('button.help.hover.background');
        border: 1px solid dt('button.help.hover.border.color');
        color: dt('button.help.hover.color');
    }

    .p-button-help:not(:disabled):active {
        background: dt('button.help.active.background');
        border: 1px solid dt('button.help.active.border.color');
        color: dt('button.help.active.color');
    }

    .p-button-help:focus-visible {
        outline-color: dt('button.help.focus.ring.color');
        box-shadow: dt('button.help.focus.ring.shadow');
    }

    .p-button-danger {
        background: dt('button.danger.background');
        border: 1px solid dt('button.danger.border.color');
        color: dt('button.danger.color');
    }

    .p-button-danger:not(:disabled):hover {
        background: dt('button.danger.hover.background');
        border: 1px solid dt('button.danger.hover.border.color');
        color: dt('button.danger.hover.color');
    }

    .p-button-danger:not(:disabled):active {
        background: dt('button.danger.active.background');
        border: 1px solid dt('button.danger.active.border.color');
        color: dt('button.danger.active.color');
    }

    .p-button-danger:focus-visible {
        outline-color: dt('button.danger.focus.ring.color');
        box-shadow: dt('button.danger.focus.ring.shadow');
    }

    .p-button-contrast {
        background: dt('button.contrast.background');
        border: 1px solid dt('button.contrast.border.color');
        color: dt('button.contrast.color');
    }

    .p-button-contrast:not(:disabled):hover {
        background: dt('button.contrast.hover.background');
        border: 1px solid dt('button.contrast.hover.border.color');
        color: dt('button.contrast.hover.color');
    }

    .p-button-contrast:not(:disabled):active {
        background: dt('button.contrast.active.background');
        border: 1px solid dt('button.contrast.active.border.color');
        color: dt('button.contrast.active.color');
    }

    .p-button-contrast:focus-visible {
        outline-color: dt('button.contrast.focus.ring.color');
        box-shadow: dt('button.contrast.focus.ring.shadow');
    }

    .p-button-outlined {
        background: transparent;
        border-color: dt('button.outlined.primary.border.color');
        color: dt('button.outlined.primary.color');
    }

    .p-button-outlined:not(:disabled):hover {
        background: dt('button.outlined.primary.hover.background');
        border-color: dt('button.outlined.primary.border.color');
        color: dt('button.outlined.primary.color');
    }

    .p-button-outlined:not(:disabled):active {
        background: dt('button.outlined.primary.active.background');
        border-color: dt('button.outlined.primary.border.color');
        color: dt('button.outlined.primary.color');
    }

    .p-button-outlined.p-button-secondary {
        border-color: dt('button.outlined.secondary.border.color');
        color: dt('button.outlined.secondary.color');
    }

    .p-button-outlined.p-button-secondary:not(:disabled):hover {
        background: dt('button.outlined.secondary.hover.background');
        border-color: dt('button.outlined.secondary.border.color');
        color: dt('button.outlined.secondary.color');
    }

    .p-button-outlined.p-button-secondary:not(:disabled):active {
        background: dt('button.outlined.secondary.active.background');
        border-color: dt('button.outlined.secondary.border.color');
        color: dt('button.outlined.secondary.color');
    }

    .p-button-outlined.p-button-success {
        border-color: dt('button.outlined.success.border.color');
        color: dt('button.outlined.success.color');
    }

    .p-button-outlined.p-button-success:not(:disabled):hover {
        background: dt('button.outlined.success.hover.background');
        border-color: dt('button.outlined.success.border.color');
        color: dt('button.outlined.success.color');
    }

    .p-button-outlined.p-button-success:not(:disabled):active {
        background: dt('button.outlined.success.active.background');
        border-color: dt('button.outlined.success.border.color');
        color: dt('button.outlined.success.color');
    }

    .p-button-outlined.p-button-info {
        border-color: dt('button.outlined.info.border.color');
        color: dt('button.outlined.info.color');
    }

    .p-button-outlined.p-button-info:not(:disabled):hover {
        background: dt('button.outlined.info.hover.background');
        border-color: dt('button.outlined.info.border.color');
        color: dt('button.outlined.info.color');
    }

    .p-button-outlined.p-button-info:not(:disabled):active {
        background: dt('button.outlined.info.active.background');
        border-color: dt('button.outlined.info.border.color');
        color: dt('button.outlined.info.color');
    }

    .p-button-outlined.p-button-warn {
        border-color: dt('button.outlined.warn.border.color');
        color: dt('button.outlined.warn.color');
    }

    .p-button-outlined.p-button-warn:not(:disabled):hover {
        background: dt('button.outlined.warn.hover.background');
        border-color: dt('button.outlined.warn.border.color');
        color: dt('button.outlined.warn.color');
    }

    .p-button-outlined.p-button-warn:not(:disabled):active {
        background: dt('button.outlined.warn.active.background');
        border-color: dt('button.outlined.warn.border.color');
        color: dt('button.outlined.warn.color');
    }

    .p-button-outlined.p-button-help {
        border-color: dt('button.outlined.help.border.color');
        color: dt('button.outlined.help.color');
    }

    .p-button-outlined.p-button-help:not(:disabled):hover {
        background: dt('button.outlined.help.hover.background');
        border-color: dt('button.outlined.help.border.color');
        color: dt('button.outlined.help.color');
    }

    .p-button-outlined.p-button-help:not(:disabled):active {
        background: dt('button.outlined.help.active.background');
        border-color: dt('button.outlined.help.border.color');
        color: dt('button.outlined.help.color');
    }

    .p-button-outlined.p-button-danger {
        border-color: dt('button.outlined.danger.border.color');
        color: dt('button.outlined.danger.color');
    }

    .p-button-outlined.p-button-danger:not(:disabled):hover {
        background: dt('button.outlined.danger.hover.background');
        border-color: dt('button.outlined.danger.border.color');
        color: dt('button.outlined.danger.color');
    }

    .p-button-outlined.p-button-danger:not(:disabled):active {
        background: dt('button.outlined.danger.active.background');
        border-color: dt('button.outlined.danger.border.color');
        color: dt('button.outlined.danger.color');
    }

    .p-button-outlined.p-button-contrast {
        border-color: dt('button.outlined.contrast.border.color');
        color: dt('button.outlined.contrast.color');
    }

    .p-button-outlined.p-button-contrast:not(:disabled):hover {
        background: dt('button.outlined.contrast.hover.background');
        border-color: dt('button.outlined.contrast.border.color');
        color: dt('button.outlined.contrast.color');
    }

    .p-button-outlined.p-button-contrast:not(:disabled):active {
        background: dt('button.outlined.contrast.active.background');
        border-color: dt('button.outlined.contrast.border.color');
        color: dt('button.outlined.contrast.color');
    }

    .p-button-outlined.p-button-plain {
        border-color: dt('button.outlined.plain.border.color');
        color: dt('button.outlined.plain.color');
    }

    .p-button-outlined.p-button-plain:not(:disabled):hover {
        background: dt('button.outlined.plain.hover.background');
        border-color: dt('button.outlined.plain.border.color');
        color: dt('button.outlined.plain.color');
    }

    .p-button-outlined.p-button-plain:not(:disabled):active {
        background: dt('button.outlined.plain.active.background');
        border-color: dt('button.outlined.plain.border.color');
        color: dt('button.outlined.plain.color');
    }

    .p-button-text {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.primary.color');
    }

    .p-button-text:not(:disabled):hover {
        background: dt('button.text.primary.hover.background');
        border-color: transparent;
        color: dt('button.text.primary.color');
    }

    .p-button-text:not(:disabled):active {
        background: dt('button.text.primary.active.background');
        border-color: transparent;
        color: dt('button.text.primary.color');
    }

    .p-button-text.p-button-secondary {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.secondary.color');
    }

    .p-button-text.p-button-secondary:not(:disabled):hover {
        background: dt('button.text.secondary.hover.background');
        border-color: transparent;
        color: dt('button.text.secondary.color');
    }

    .p-button-text.p-button-secondary:not(:disabled):active {
        background: dt('button.text.secondary.active.background');
        border-color: transparent;
        color: dt('button.text.secondary.color');
    }

    .p-button-text.p-button-success {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.success.color');
    }

    .p-button-text.p-button-success:not(:disabled):hover {
        background: dt('button.text.success.hover.background');
        border-color: transparent;
        color: dt('button.text.success.color');
    }

    .p-button-text.p-button-success:not(:disabled):active {
        background: dt('button.text.success.active.background');
        border-color: transparent;
        color: dt('button.text.success.color');
    }

    .p-button-text.p-button-info {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.info.color');
    }

    .p-button-text.p-button-info:not(:disabled):hover {
        background: dt('button.text.info.hover.background');
        border-color: transparent;
        color: dt('button.text.info.color');
    }

    .p-button-text.p-button-info:not(:disabled):active {
        background: dt('button.text.info.active.background');
        border-color: transparent;
        color: dt('button.text.info.color');
    }

    .p-button-text.p-button-warn {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.warn.color');
    }

    .p-button-text.p-button-warn:not(:disabled):hover {
        background: dt('button.text.warn.hover.background');
        border-color: transparent;
        color: dt('button.text.warn.color');
    }

    .p-button-text.p-button-warn:not(:disabled):active {
        background: dt('button.text.warn.active.background');
        border-color: transparent;
        color: dt('button.text.warn.color');
    }

    .p-button-text.p-button-help {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.help.color');
    }

    .p-button-text.p-button-help:not(:disabled):hover {
        background: dt('button.text.help.hover.background');
        border-color: transparent;
        color: dt('button.text.help.color');
    }

    .p-button-text.p-button-help:not(:disabled):active {
        background: dt('button.text.help.active.background');
        border-color: transparent;
        color: dt('button.text.help.color');
    }

    .p-button-text.p-button-danger {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.danger.color');
    }

    .p-button-text.p-button-danger:not(:disabled):hover {
        background: dt('button.text.danger.hover.background');
        border-color: transparent;
        color: dt('button.text.danger.color');
    }

    .p-button-text.p-button-danger:not(:disabled):active {
        background: dt('button.text.danger.active.background');
        border-color: transparent;
        color: dt('button.text.danger.color');
    }

    .p-button-text.p-button-contrast {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.contrast.color');
    }

    .p-button-text.p-button-contrast:not(:disabled):hover {
        background: dt('button.text.contrast.hover.background');
        border-color: transparent;
        color: dt('button.text.contrast.color');
    }

    .p-button-text.p-button-contrast:not(:disabled):active {
        background: dt('button.text.contrast.active.background');
        border-color: transparent;
        color: dt('button.text.contrast.color');
    }

    .p-button-text.p-button-plain {
        background: transparent;
        border-color: transparent;
        color: dt('button.text.plain.color');
    }

    .p-button-text.p-button-plain:not(:disabled):hover {
        background: dt('button.text.plain.hover.background');
        border-color: transparent;
        color: dt('button.text.plain.color');
    }

    .p-button-text.p-button-plain:not(:disabled):active {
        background: dt('button.text.plain.active.background');
        border-color: transparent;
        color: dt('button.text.plain.color');
    }

    .p-button-link {
        background: transparent;
        border-color: transparent;
        color: dt('button.link.color');
    }

    .p-button-link:not(:disabled):hover {
        background: transparent;
        border-color: transparent;
        color: dt('button.link.hover.color');
    }

    .p-button-link:not(:disabled):hover .p-button-label {
        text-decoration: underline;
    }

    .p-button-link:not(:disabled):active {
        background: transparent;
        border-color: transparent;
        color: dt('button.link.active.color');
    }
`;var Ka=["content"],Za=["loadingicon"],Ja=["icon"],Ya=["*"],Gi=(t,o)=>({class:t,pt:o});function Xa(t,o){t&1&&V(0)}function es(t,o){if(t&1&&S(0,"span",7),t&2){let e=l(3);u(e.cn(e.cx("loadingIcon"),"pi-spin",e.loadingIcon||(e.buttonProps==null?null:e.buttonProps.loadingIcon))),s("pBind",e.ptm("loadingIcon")),v("aria-hidden",!0)}}function ts(t,o){if(t&1&&(D(),S(0,"svg",8)),t&2){let e=l(3);u(e.cn(e.cx("loadingIcon"),e.cx("spinnerIcon"))),s("pBind",e.ptm("loadingIcon"))("spin",!0),v("aria-hidden",!0)}}function ns(t,o){if(t&1&&(R(0),p(1,es,1,4,"span",3)(2,ts,1,5,"svg",6),z()),t&2){let e=l(2);c(),s("ngIf",e.loadingIcon||(e.buttonProps==null?null:e.buttonProps.loadingIcon)),c(),s("ngIf",!(e.loadingIcon||e.buttonProps!=null&&e.buttonProps.loadingIcon))}}function is(t,o){}function os(t,o){if(t&1&&p(0,is,0,0,"ng-template",9),t&2){let e=l(2);s("ngIf",e.loadingIconTemplate||e._loadingIconTemplate)}}function rs(t,o){if(t&1&&(R(0),p(1,ns,3,2,"ng-container",2)(2,os,1,1,null,5),z()),t&2){let e=l();c(),s("ngIf",!e.loadingIconTemplate&&!e._loadingIconTemplate),c(),s("ngTemplateOutlet",e.loadingIconTemplate||e._loadingIconTemplate)("ngTemplateOutletContext",Ye(3,Gi,e.cx("loadingIcon"),e.ptm("loadingIcon")))}}function as(t,o){if(t&1&&S(0,"span",7),t&2){let e=l(2);u(e.cn(e.cx("icon"),e.icon||(e.buttonProps==null?null:e.buttonProps.icon))),s("pBind",e.ptm("icon")),v("data-p",e.dataIconP)}}function ss(t,o){}function ls(t,o){if(t&1&&p(0,ss,0,0,"ng-template",9),t&2){let e=l(2);s("ngIf",!e.icon&&(e.iconTemplate||e._iconTemplate))}}function cs(t,o){if(t&1&&(R(0),p(1,as,1,4,"span",3)(2,ls,1,1,null,5),z()),t&2){let e=l();c(),s("ngIf",(e.icon||(e.buttonProps==null?null:e.buttonProps.icon))&&!e.iconTemplate&&!e._iconTemplate),c(),s("ngTemplateOutlet",e.iconTemplate||e._iconTemplate)("ngTemplateOutletContext",Ye(3,Gi,e.cx("icon"),e.ptm("icon")))}}function ds(t,o){if(t&1&&(g(0,"span",7),le(1),f()),t&2){let e=l();u(e.cx("label")),s("pBind",e.ptm("label")),v("aria-hidden",(e.icon||(e.buttonProps==null?null:e.buttonProps.icon))&&!(e.label||e.buttonProps!=null&&e.buttonProps.label))("data-p",e.dataLabelP),c(),he(e.label||(e.buttonProps==null?null:e.buttonProps.label))}}function ps(t,o){if(t&1&&S(0,"p-badge",10),t&2){let e=l();s("value",e.badge||(e.buttonProps==null?null:e.buttonProps.badge))("severity",e.badgeSeverity||(e.buttonProps==null?null:e.buttonProps.badgeSeverity))("pt",e.ptm("pcBadge"))("unstyled",e.unstyled())}}var us={root:({instance:t})=>["p-button p-component",{"p-button-icon-only":t.hasIcon&&!t.label&&!t.buttonProps?.label&&!t.badge,"p-button-vertical":(t.iconPos==="top"||t.iconPos==="bottom")&&t.label,"p-button-loading":t.loading||t.buttonProps?.loading,"p-button-link":t.link||t.buttonProps?.link,[`p-button-${t.severity||t.buttonProps?.severity}`]:t.severity||t.buttonProps?.severity,"p-button-raised":t.raised||t.buttonProps?.raised,"p-button-rounded":t.rounded||t.buttonProps?.rounded,"p-button-text":t.text||t.variant==="text"||t.buttonProps?.text||t.buttonProps?.variant==="text","p-button-outlined":t.outlined||t.variant==="outlined"||t.buttonProps?.outlined||t.buttonProps?.variant==="outlined","p-button-sm":t.size==="small"||t.buttonProps?.size==="small","p-button-lg":t.size==="large"||t.buttonProps?.size==="large","p-button-plain":t.plain||t.buttonProps?.plain,"p-button-fluid":t.hasFluid}],loadingIcon:"p-button-loading-icon",icon:({instance:t})=>["p-button-icon",{[`p-button-icon-${t.iconPos||t.buttonProps?.iconPos}`]:t.label||t.buttonProps?.label,"p-button-icon-left":(t.iconPos==="left"||t.buttonProps?.iconPos==="left")&&t.label||t.buttonProps?.label,"p-button-icon-right":(t.iconPos==="right"||t.buttonProps?.iconPos==="right")&&t.label||t.buttonProps?.label,"p-button-icon-top":(t.iconPos==="top"||t.buttonProps?.iconPos==="top")&&t.label||t.buttonProps?.label,"p-button-icon-bottom":(t.iconPos==="bottom"||t.buttonProps?.iconPos==="bottom")&&t.label||t.buttonProps?.label},t.icon,t.buttonProps?.icon],spinnerIcon:({instance:t})=>Object.entries(t.cx("icon")).filter(([,o])=>!!o).reduce((o,[e])=>o+` ${e}`,"p-button-loading-icon"),label:"p-button-label"},Ui=(()=>{class t extends J{name="button";style=$i;classes=us;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var ji=new Q("BUTTON_INSTANCE");var ln=(()=>{class t extends te{componentName="Button";hostName="";$pcButton=m(ji,{optional:!0,skipSelf:!0})??void 0;bindDirectiveInstance=m(w,{self:!0});_componentStyle=m(Ui);onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptm("host"))}type="button";badge;disabled;raised=!1;rounded=!1;text=!1;plain=!1;outlined=!1;link=!1;tabindex;size;variant;style;styleClass;badgeClass;badgeSeverity="secondary";ariaLabel;autofocus;iconPos="left";icon;label;loading=!1;loadingIcon;severity;buttonProps;fluid=A(void 0,{transform:_});onClick=new O;onFocus=new O;onBlur=new O;contentTemplate;loadingIconTemplate;iconTemplate;templates;pcFluid=m(ei,{optional:!0,host:!0,skipSelf:!0});get hasFluid(){return this.fluid()??!!this.pcFluid}get hasIcon(){return this.icon||this.buttonProps?.icon||this.iconTemplate||this._iconTemplate||this.loadingIcon||this.loadingIconTemplate||this._loadingIconTemplate}_contentTemplate;_iconTemplate;_loadingIconTemplate;onAfterContentInit(){this.templates?.forEach(e=>{switch(e.getType()){case"content":this._contentTemplate=e.template;break;case"icon":this._iconTemplate=e.template;break;case"loadingicon":this._loadingIconTemplate=e.template;break;default:this._contentTemplate=e.template;break}})}get dataP(){return this.cn({[this.size]:this.size,"icon-only":this.hasIcon&&!this.label&&!this.badge,loading:this.loading,fluid:this.hasFluid,rounded:this.rounded,raised:this.raised,outlined:this.outlined||this.variant==="outlined",text:this.text||this.variant==="text",link:this.link,vertical:(this.iconPos==="top"||this.iconPos==="bottom")&&this.label})}get dataIconP(){return this.cn({[this.iconPos]:this.iconPos,[this.size]:this.size})}get dataLabelP(){return this.cn({[this.size]:this.size,"icon-only":this.hasIcon&&!this.label&&!this.badge})}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-button"]],contentQueries:function(i,n,r){if(i&1&&ue(r,Ka,5)(r,Za,5)(r,Ja,5)(r,me,4),i&2){let a;C(a=x())&&(n.contentTemplate=a.first),C(a=x())&&(n.loadingIconTemplate=a.first),C(a=x())&&(n.iconTemplate=a.first),C(a=x())&&(n.templates=a)}},inputs:{hostName:"hostName",type:"type",badge:"badge",disabled:[2,"disabled","disabled",_],raised:[2,"raised","raised",_],rounded:[2,"rounded","rounded",_],text:[2,"text","text",_],plain:[2,"plain","plain",_],outlined:[2,"outlined","outlined",_],link:[2,"link","link",_],tabindex:[2,"tabindex","tabindex",H],size:"size",variant:"variant",style:"style",styleClass:"styleClass",badgeClass:"badgeClass",badgeSeverity:"badgeSeverity",ariaLabel:"ariaLabel",autofocus:[2,"autofocus","autofocus",_],iconPos:"iconPos",icon:"icon",label:"label",loading:[2,"loading","loading",_],loadingIcon:"loadingIcon",severity:"severity",buttonProps:"buttonProps",fluid:[1,"fluid"]},outputs:{onClick:"onClick",onFocus:"onFocus",onBlur:"onBlur"},features:[G([Ui,{provide:ji,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],ngContentSelectors:Ya,decls:7,vars:17,consts:[["pRipple","",3,"click","focus","blur","ngStyle","disabled","pAutoFocus","pBind"],[4,"ngTemplateOutlet"],[4,"ngIf"],[3,"class","pBind",4,"ngIf"],[3,"value","severity","pt","unstyled",4,"ngIf"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],["data-p-icon","spinner",3,"class","pBind","spin",4,"ngIf"],[3,"pBind"],["data-p-icon","spinner",3,"pBind","spin"],[3,"ngIf"],[3,"value","severity","pt","unstyled"]],template:function(i,n){i&1&&(De(),g(0,"button",0),M("click",function(a){return n.onClick.emit(a)})("focus",function(a){return n.onFocus.emit(a)})("blur",function(a){return n.onBlur.emit(a)}),Ce(1),p(2,Xa,1,0,"ng-container",1)(3,rs,3,6,"ng-container",2)(4,cs,3,6,"ng-container",2)(5,ds,2,6,"span",3)(6,ps,1,4,"p-badge",4),f()),i&2&&(u(n.cn(n.cx("root"),n.styleClass,n.buttonProps==null?null:n.buttonProps.styleClass)),s("ngStyle",n.style||(n.buttonProps==null?null:n.buttonProps.style))("disabled",n.disabled||n.loading||(n.buttonProps==null?null:n.buttonProps.disabled))("pAutoFocus",n.autofocus||(n.buttonProps==null?null:n.buttonProps.autofocus))("pBind",n.ptm("root")),v("type",n.type||(n.buttonProps==null?null:n.buttonProps.type))("aria-label",n.ariaLabel||(n.buttonProps==null?null:n.buttonProps.ariaLabel))("tabindex",n.tabindex||(n.buttonProps==null?null:n.buttonProps.tabindex))("data-p",n.dataP)("data-p-disabled",n.disabled||n.loading||(n.buttonProps==null?null:n.buttonProps.disabled))("data-p-severity",n.severity||(n.buttonProps==null?null:n.buttonProps.severity)),c(2),s("ngTemplateOutlet",n.contentTemplate||n._contentTemplate),c(),s("ngIf",n.loading||(n.buttonProps==null?null:n.buttonProps.loading)),c(),s("ngIf",!(n.loading||n.buttonProps!=null&&n.buttonProps.loading)),c(),s("ngIf",!n.contentTemplate&&!n._contentTemplate&&(n.label||(n.buttonProps==null?null:n.buttonProps.label))),c(),s("ngIf",!n.contentTemplate&&!n._contentTemplate&&(n.badge||(n.buttonProps==null?null:n.buttonProps.badge))))},dependencies:[j,de,pe,Re,at,rt,Mt,Ge,je,P,w],encapsulation:2,changeDetection:0})}return t})(),Wm=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[j,ln,P,P]})}return t})();var qi=(()=>{class t extends te{pFocusTrapDisabled=!1;platformId=m(ft);document=m(yn);firstHiddenFocusableElement;lastHiddenFocusableElement;onInit(){we(this.platformId)&&!this.pFocusTrapDisabled&&!this.firstHiddenFocusableElement&&!this.lastHiddenFocusableElement&&this.createHiddenFocusableElements()}onChanges(e){e.pFocusTrapDisabled&&we(this.platformId)&&(e.pFocusTrapDisabled.currentValue?this.removeHiddenFocusableElements():this.createHiddenFocusableElements())}removeHiddenFocusableElements(){this.firstHiddenFocusableElement&&this.firstHiddenFocusableElement.parentNode&&this.firstHiddenFocusableElement.parentNode.removeChild(this.firstHiddenFocusableElement),this.lastHiddenFocusableElement&&this.lastHiddenFocusableElement.parentNode&&this.lastHiddenFocusableElement.parentNode.removeChild(this.lastHiddenFocusableElement)}getComputedSelector(e){return`:not(.p-hidden-focusable):not([data-p-hidden-focusable="true"])${e??""}`}createHiddenFocusableElements(){let i=n=>Xt("span",{class:"p-hidden-accessible p-hidden-focusable",tabindex:"0",role:"presentation","aria-hidden":!0,"data-p-hidden-accessible":!0,"data-p-hidden-focusable":!0,onFocus:n?.bind(this)});this.firstHiddenFocusableElement=i(this.onFirstHiddenElementFocus),this.lastHiddenFocusableElement=i(this.onLastHiddenElementFocus),this.firstHiddenFocusableElement.setAttribute("data-pc-section","firstfocusableelement"),this.lastHiddenFocusableElement.setAttribute("data-pc-section","lastfocusableelement"),this.el.nativeElement.prepend(this.firstHiddenFocusableElement),this.el.nativeElement.append(this.lastHiddenFocusableElement)}onFirstHiddenElementFocus(e){let{currentTarget:i,relatedTarget:n}=e,r=n===this.lastHiddenFocusableElement||!this.el.nativeElement?.contains(n)?Ln(i.parentElement,":not(.p-hidden-focusable)"):this.lastHiddenFocusableElement;Le(r)}onLastHiddenElementFocus(e){let{currentTarget:i,relatedTarget:n}=e,r=n===this.firstHiddenFocusableElement||!this.el.nativeElement?.contains(n)?On(i.parentElement,":not(.p-hidden-focusable)"):this.firstHiddenFocusableElement;Le(r)}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275dir=_t({type:t,selectors:[["","pFocusTrap",""]],inputs:{pFocusTrapDisabled:[2,"pFocusTrapDisabled","pFocusTrapDisabled",_]},features:[E]})}return t})(),Wi=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({})}return t})();var Qi=`
    .p-drawer {
        display: flex;
        flex-direction: column;
        transform: translate3d(0px, 0px, 0px);
        position: relative;
        transition: transform 0.3s;
        background: dt('drawer.background');
        color: dt('drawer.color');
        border-style: solid;
        border-color: dt('drawer.border.color');
        box-shadow: dt('drawer.shadow');
    }

    .p-drawer-content {
        overflow-y: auto;
        flex-grow: 1;
        padding: dt('drawer.content.padding');
    }

    .p-drawer-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-shrink: 0;
        padding: dt('drawer.header.padding');
    }

    .p-drawer-footer {
        padding: dt('drawer.footer.padding');
    }

    .p-drawer-title {
        font-weight: dt('drawer.title.font.weight');
        font-size: dt('drawer.title.font.size');
    }

    .p-drawer-full .p-drawer {
        transition: none;
        transform: none;
        width: 100vw !important;
        height: 100vh !important;
        max-height: 100%;
        top: 0px !important;
        left: 0px !important;
        border-width: 1px;
    }

    .p-drawer-left .p-drawer-enter-active {
        animation: p-animate-drawer-enter-left 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .p-drawer-left .p-drawer-leave-active {
        animation: p-animate-drawer-leave-left 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }

    .p-drawer-right .p-drawer-enter-active {
        animation: p-animate-drawer-enter-right 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .p-drawer-right .p-drawer-leave-active {
        animation: p-animate-drawer-leave-right 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }

    .p-drawer-top .p-drawer-enter-active {
        animation: p-animate-drawer-enter-top 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .p-drawer-top .p-drawer-leave-active {
        animation: p-animate-drawer-leave-top 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }

    .p-drawer-bottom .p-drawer-enter-active {
        animation: p-animate-drawer-enter-bottom 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .p-drawer-bottom .p-drawer-leave-active {
        animation: p-animate-drawer-leave-bottom 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }

    .p-drawer-full .p-drawer-enter-active {
        animation: p-animate-drawer-enter-full 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    .p-drawer-full .p-drawer-leave-active {
        animation: p-animate-drawer-leave-full 0.5s cubic-bezier(0.32, 0.72, 0, 1);
    }
    
    .p-drawer-left .p-drawer {
        width: 20rem;
        height: 100%;
        border-inline-end-width: 1px;
    }

    .p-drawer-right .p-drawer {
        width: 20rem;
        height: 100%;
        border-inline-start-width: 1px;
    }

    .p-drawer-top .p-drawer {
        height: 10rem;
        width: 100%;
        border-block-end-width: 1px;
    }

    .p-drawer-bottom .p-drawer {
        height: 10rem;
        width: 100%;
        border-block-start-width: 1px;
    }

    .p-drawer-left .p-drawer-content,
    .p-drawer-right .p-drawer-content,
    .p-drawer-top .p-drawer-content,
    .p-drawer-bottom .p-drawer-content {
        width: 100%;
        height: 100%;
    }

    .p-drawer-open {
        display: flex;
    }

    .p-drawer-mask:dir(rtl) {
        flex-direction: row-reverse;
    }

    @keyframes p-animate-drawer-enter-left {
        from {
            transform: translate3d(-100%, 0px, 0px);
        }
    }

    @keyframes p-animate-drawer-leave-left {
        to {
            transform: translate3d(-100%, 0px, 0px);
        }
    }

    @keyframes p-animate-drawer-enter-right {
        from {
            transform: translate3d(100%, 0px, 0px);
        }
    }

    @keyframes p-animate-drawer-leave-right {
        to {
            transform: translate3d(100%, 0px, 0px);
        }
    }

    @keyframes p-animate-drawer-enter-top {
        from {
            transform: translate3d(0px, -100%, 0px);
        }
    }

    @keyframes p-animate-drawer-leave-top {
        to {
            transform: translate3d(0px, -100%, 0px);
        }
    }

    @keyframes p-animate-drawer-enter-bottom {
        from {
            transform: translate3d(0px, 100%, 0px);
        }
    }

    @keyframes p-animate-drawer-leave-bottom {
        to {
            transform: translate3d(0px, 100%, 0px);
        }
    }

    @keyframes p-animate-drawer-enter-full {
        from {
            opacity: 0;
            transform: scale(0.93);
        }
    }

    @keyframes p-animate-drawer-leave-full {
        to {
            opacity: 0;
            transform: scale(0.93);
        }
    }
`;var bs=["header"],gs=["footer"],fs=["content"],_s=["closeicon"],ys=["headless"],vs=["container"],Cs=["closeButton"],xs=["*"];function ws(t,o){t&1&&V(0)}function Is(t,o){if(t&1&&p(0,ws,1,0,"ng-container",4),t&2){let e=l(2);s("ngTemplateOutlet",e.headlessTemplate||e._headlessTemplate)}}function ks(t,o){t&1&&V(0)}function Ts(t,o){if(t&1&&(g(0,"div",9),le(1),f()),t&2){let e=l(3);u(e.cx("title")),s("pBind",e.ptm("title")),c(),he(e.header)}}function Ss(t,o){t&1&&(D(),S(0,"svg",12)),t&2&&v("data-pc-section","closeicon")}function Es(t,o){}function Bs(t,o){t&1&&p(0,Es,0,0,"ng-template")}function Ps(t,o){if(t&1&&p(0,Ss,1,1,"svg",11)(1,Bs,1,0,null,4),t&2){let e=l(4);s("ngIf",!e.closeIconTemplate&&!e._closeIconTemplate),c(),s("ngTemplateOutlet",e.closeIconTemplate||e._closeIconTemplate)}}function Ds(t,o){if(t&1){let e=F();g(0,"p-button",10),M("onClick",function(n){h(e);let r=l(3);return b(r.close(n))})("keydown.enter",function(n){h(e);let r=l(3);return b(r.close(n))}),p(1,Ps,2,2,"ng-template",null,1,Ae),f()}if(t&2){let e=l(3);s("pt",e.ptm("pcCloseButton"))("ngClass",e.cx("pcCloseButton"))("buttonProps",e.closeButtonProps)("ariaLabel",e.ariaCloseLabel)("unstyled",e.unstyled()),v("data-pc-group-section","iconcontainer")}}function Ms(t,o){t&1&&V(0)}function Ls(t,o){t&1&&V(0)}function Os(t,o){if(t&1&&(R(0),g(1,"div",5),p(2,Ls,1,0,"ng-container",4),f(),z()),t&2){let e=l(3);c(),s("pBind",e.ptm("footer"))("ngClass",e.cx("footer")),v("data-pc-section","footer"),c(),s("ngTemplateOutlet",e.footerTemplate||e._footerTemplate)}}function Fs(t,o){if(t&1&&(g(0,"div",5),p(1,ks,1,0,"ng-container",4)(2,Ts,2,4,"div",6)(3,Ds,3,6,"p-button",7),f(),g(4,"div",5),Ce(5),p(6,Ms,1,0,"ng-container",4),f(),p(7,Os,3,4,"ng-container",8)),t&2){let e=l(2);s("pBind",e.ptm("header"))("ngClass",e.cx("header")),v("data-pc-section","header"),c(),s("ngTemplateOutlet",e.headerTemplate||e._headerTemplate),c(),s("ngIf",e.header),c(),s("ngIf",e.showCloseIcon&&e.closable),c(),s("pBind",e.ptm("content"))("ngClass",e.cx("content")),v("data-pc-section","content"),c(2),s("ngTemplateOutlet",e.contentTemplate||e._contentTemplate),c(),s("ngIf",e.footerTemplate||e._footerTemplate)}}function Ns(t,o){if(t&1){let e=F();g(0,"div",3,0),M("pMotionOnBeforeEnter",function(n){h(e);let r=l();return b(r.onBeforeEnter(n))})("pMotionOnAfterLeave",function(n){h(e);let r=l();return b(r.onAfterLeave(n))})("keydown",function(n){h(e);let r=l();return b(r.onKeyDown(n))}),ae(2,Is,1,1,"ng-container")(3,Fs,8,11),f()}if(t&2){let e=l();xe(e.style),u(e.cn(e.cx("root"),e.styleClass)),s("pBind",e.ptm("root"))("pMotion",e.visible)("pMotionAppear",!0)("pMotionEnterActiveClass",e.$enterAnimation())("pMotionLeaveActiveClass",e.$leaveAnimation())("pMotionOptions",e.computedMotionOptions()),v("data-p",e.dataP)("data-p-open",e.visible),c(2),se(e.headlessTemplate||e._headlessTemplate?2:3)}}var Vs=`
${Qi}

/** For PrimeNG **/
.p-drawer {
    position: fixed;
}

.p-drawer-left {
    top: 0;
    left: 0;
    width: 20rem;
    height: 100%;
    border-inline-end-width: 1px;
}

.p-drawer-right {
    top: 0;
    right: 0;
    width: 20rem;
    height: 100%;
    border-inline-start-width: 1px;
}

.p-drawer-top {
    top: 0;
    left: 0;
    width: 100%;
    height: 10rem;
    border-block-end-width: 1px;
}

.p-drawer-bottom {
    bottom: 0;
    left: 0;
    width: 100%;
    height: 10rem;
    border-block-start-width: 1px;
}

.p-drawer-full {
    width: 100%;
    height: 100%;
    top: 0;
    left: 0;
    -webkit-transition: none;
    transition: none;
}

/* Animations */
.p-drawer-enter-left {
    animation: p-animate-drawer-enter-left 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-leave-left {
    animation: p-animate-drawer-leave-left 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-enter-right {
    animation: p-animate-drawer-enter-right 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-leave-right {
    animation: p-animate-drawer-leave-right 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-enter-top {
    animation: p-animate-drawer-enter-top 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-leave-top {
    animation: p-animate-drawer-leave-top 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-enter-bottom {
    animation: p-animate-drawer-enter-bottom 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-leave-bottom {
    animation: p-animate-drawer-leave-bottom 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-enter-full {
    animation: p-animate-drawer-enter-full 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}

.p-drawer-leave-full {
    animation: p-animate-drawer-leave-full 0.5s cubic-bezier(0.32, 0.72, 0, 1);
}
`,As={mask:({instance:t})=>["p-drawer-mask",{"p-overlay-mask p-overlay-mask-enter-active":t.modal},{"p-drawer-full":t.fullScreen()}],root:({instance:t})=>["p-drawer p-component",{"p-drawer-full":t.fullScreen(),"p-drawer-open":t.visible},`p-drawer-${t.position()}`],header:"p-drawer-header",title:"p-drawer-title",pcCloseButton:"p-drawer-close-button",content:"p-drawer-content",footer:"p-drawer-footer"},Ki=(()=>{class t extends J{name="drawer";style=Vs;classes=As;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var Zi=new Q("DRAWER_INSTANCE"),Rs=(()=>{class t extends te{componentName="Drawer";$pcDrawer=m(Zi,{optional:!0,skipSelf:!0})??void 0;bindDirectiveInstance=m(w,{self:!0});onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptm("host"))}appendTo=A(void 0);motionOptions=A(void 0);computedMotionOptions=oe(()=>Se(Se({},this.ptm("motion")),this.motionOptions()));blockScroll=!1;style;styleClass;ariaCloseLabel;autoZIndex=!0;baseZIndex=0;modal=!0;closeButtonProps={severity:"secondary",text:!0,rounded:!0};dismissible=!0;showCloseIcon=!0;closeOnEscape=!0;transitionOptions="150ms cubic-bezier(0, 0, 0.2, 1)";get visible(){return this._visible??!1}set visible(e){this._visible=e,this._visible&&!this.modalVisible&&(this.modalVisible=!0)}position=A("left");fullScreen=A(!1);$enterAnimation=oe(()=>this.fullScreen()?"p-drawer-enter-full":`p-drawer-enter-${this.position()}`);$leaveAnimation=oe(()=>this.fullScreen()?"p-drawer-leave-full":`p-drawer-leave-${this.position()}`);header;maskStyle;closable=!0;onShow=new O;onHide=new O;visibleChange=new O;containerViewChild;closeButtonViewChild;initialized;_visible;_position="left";_fullScreen=!1;modalVisible=!1;container;mask;maskClickListener;documentEscapeListener;animationEndListener;_componentStyle=m(Ki);onAfterViewInit(){this.initialized=!0}headerTemplate;footerTemplate;contentTemplate;closeIconTemplate;headlessTemplate;$appendTo=oe(()=>this.appendTo()||this.config.overlayAppendTo());_headerTemplate;_footerTemplate;_contentTemplate;_closeIconTemplate;_headlessTemplate;templates;onAfterContentInit(){this.templates?.forEach(e=>{switch(e.getType()){case"content":this._contentTemplate=e.template;break;case"header":this._headerTemplate=e.template;break;case"footer":this._footerTemplate=e.template;break;case"closeicon":this._closeIconTemplate=e.template;break;case"headless":this._headlessTemplate=e.template;break;default:this._contentTemplate=e.template;break}})}onKeyDown(e){e.code==="Escape"&&this.hide(!1)}show(){this.container?.setAttribute(this.$attrSelector,""),this.autoZIndex&&Ie.set("modal",this.container,this.baseZIndex||this.config.zIndex.modal),this.modal&&this.enableModality(),this.onShow.emit({}),this.visibleChange.emit(!0)}hide(e=!0){e&&this.onHide.emit({}),this.modal&&this.disableModality()}close(e){this.hide(),this.visibleChange.emit(!1),e.preventDefault()}enableModality(){let e=this.document.querySelectorAll('[data-p-open="true"]'),i=e.length,n=i==1?String(parseInt(this.container.style.zIndex)-1):String(parseInt(e[i-1].style.zIndex)-1);if(!this.mask){if(this.mask=this.renderer.createElement("div"),this.mask){let r=`z-index: ${n};${this.getMaskStyle()}`;en(this.mask,"style",r),en(this.mask,"data-p",this.dataP),kt(this.mask,this.cx("mask"))}this.dismissible&&(this.maskClickListener=this.renderer.listen(this.mask,"click",r=>{this.dismissible&&this.close(r)})),this.renderer.appendChild(this.document.body,this.mask),this.blockScroll&&Jn()}}getMaskStyle(){return this.maskStyle?Object.entries(this.maskStyle).map(([e,i])=>`${e}: ${i}`).join("; "):""}disableModality(){this.mask&&(!this.$unstyled()&&Jt(this.mask,"p-overlay-mask-enter-active"),!this.$unstyled()&&kt(this.mask,"p-overlay-mask-leave-active"),this.animationEndListener=this.renderer.listen(this.mask,"animationend",this.destroyModal.bind(this)))}destroyModal(){this.unbindMaskClickListener(),this.mask&&this.renderer.removeChild(this.document.body,this.mask),this.blockScroll&&Yn(),this.unbindAnimationEndListener(),this.mask=null}onBeforeEnter(e){this.container=e.element,this.appendContainer(),this.show(),this.closeOnEscape&&this.bindDocumentEscapeListener()}onAfterLeave(){this.hide(!1),Ie.clear(this.container),this.unbindGlobalListeners(),this.modalVisible=!1,this.container=null}appendContainer(){this.$appendTo()&&this.$appendTo()!=="self"&&(this.$appendTo()==="body"?ze(this.document.body,this.container):ze(this.$appendTo(),this.container))}bindDocumentEscapeListener(){let e=this.el?this.el.nativeElement.ownerDocument:this.document;this.documentEscapeListener=this.renderer.listen(e,"keydown",i=>{i.which==27&&parseInt(this.container?.style.zIndex)===Ie.get(this.container)&&this.close(i)})}unbindDocumentEscapeListener(){this.documentEscapeListener&&(this.documentEscapeListener(),this.documentEscapeListener=null)}unbindMaskClickListener(){this.maskClickListener&&(this.maskClickListener(),this.maskClickListener=null)}unbindGlobalListeners(){this.unbindMaskClickListener(),this.unbindDocumentEscapeListener()}unbindAnimationEndListener(){this.animationEndListener&&this.mask&&(this.animationEndListener(),this.animationEndListener=null)}onDestroy(){this.initialized=!1,this.visible&&this.modal&&this.destroyModal(),this.$appendTo()&&this.container&&this.renderer.appendChild(this.el.nativeElement,this.container),this.container&&this.autoZIndex&&Ie.clear(this.container),this.container=null,this.unbindGlobalListeners(),this.unbindAnimationEndListener()}get dataP(){return this.cn({"full-screen":this.position()==="full",[this.position()]:this.position(),open:this.visible,modal:this.modal})}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-drawer"]],contentQueries:function(i,n,r){if(i&1&&ue(r,bs,4)(r,gs,4)(r,fs,4)(r,_s,4)(r,ys,4)(r,me,4),i&2){let a;C(a=x())&&(n.headerTemplate=a.first),C(a=x())&&(n.footerTemplate=a.first),C(a=x())&&(n.contentTemplate=a.first),C(a=x())&&(n.closeIconTemplate=a.first),C(a=x())&&(n.headlessTemplate=a.first),C(a=x())&&(n.templates=a)}},viewQuery:function(i,n){if(i&1&&Me(vs,5)(Cs,5),i&2){let r;C(r=x())&&(n.containerViewChild=r.first),C(r=x())&&(n.closeButtonViewChild=r.first)}},inputs:{appendTo:[1,"appendTo"],motionOptions:[1,"motionOptions"],blockScroll:[2,"blockScroll","blockScroll",_],style:"style",styleClass:"styleClass",ariaCloseLabel:"ariaCloseLabel",autoZIndex:[2,"autoZIndex","autoZIndex",_],baseZIndex:[2,"baseZIndex","baseZIndex",H],modal:[2,"modal","modal",_],closeButtonProps:"closeButtonProps",dismissible:[2,"dismissible","dismissible",_],showCloseIcon:[2,"showCloseIcon","showCloseIcon",_],closeOnEscape:[2,"closeOnEscape","closeOnEscape",_],transitionOptions:"transitionOptions",visible:"visible",position:[1,"position"],fullScreen:[1,"fullScreen"],header:"header",maskStyle:"maskStyle",closable:[2,"closable","closable",_]},outputs:{onShow:"onShow",onHide:"onHide",visibleChange:"visibleChange"},features:[G([Ki,{provide:Zi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],ngContentSelectors:xs,decls:1,vars:1,consts:[["container",""],["icon",""],["role","complementary","pFocusTrap","",3,"pBind","pMotion","pMotionAppear","pMotionEnterActiveClass","pMotionLeaveActiveClass","pMotionOptions","class","style"],["role","complementary","pFocusTrap","",3,"pMotionOnBeforeEnter","pMotionOnAfterLeave","keydown","pBind","pMotion","pMotionAppear","pMotionEnterActiveClass","pMotionLeaveActiveClass","pMotionOptions"],[4,"ngTemplateOutlet"],[3,"pBind","ngClass"],[3,"pBind","class",4,"ngIf"],[3,"pt","ngClass","buttonProps","ariaLabel","unstyled","onClick","keydown.enter",4,"ngIf"],[4,"ngIf"],[3,"pBind"],[3,"onClick","keydown.enter","pt","ngClass","buttonProps","ariaLabel","unstyled"],["data-p-icon","times",4,"ngIf"],["data-p-icon","times"]],template:function(i,n){i&1&&(De(),ae(0,Ns,4,13,"div",2)),i&2&&se(n.modalVisible?0:-1)},dependencies:[j,et,de,pe,ln,Lt,P,w,Wi,qi,Ot,ri],encapsulation:2,changeDetection:0})}return t})(),Eh=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[Rs,P,P]})}return t})();var zs=["*"],Hs=`
.p-overlaybadge {
    position: relative;
}

.p-overlaybadge .p-badge {
    position: absolute;
    top: 0;
    right: 0;
    transform: translate(50%, -50%);
    transform-origin: 100% 0;
    margin: 0;
    outline-width: dt('overlaybadge.outline.width');
    outline-style: solid;
    outline-color: dt('overlaybadge.outline.color');
}
`,$s={root:"p-overlaybadge"},Ji=(()=>{class t extends J{name="overlaybadge";style=Hs;classes=$s;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})(),Yi=new Q("OVERLAYBADGE_INSTANCE"),Us=(()=>{class t extends te{componentName="OverlayBadge";$pcOverlayBadge=m(Yi,{optional:!0,skipSelf:!0})??void 0;bindDirectiveInstance=m(w,{self:!0});styleClass;style;badgeSize;severity;value;badgeDisabled=!1;set size(e){this._size=e,!this.badgeSize&&this.size&&console.log("size property is deprecated and will removed in v18, use badgeSize instead.")}get size(){return this._size}_size;onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptm("host"))}_componentStyle=m(Ji);constructor(){super()}static \u0275fac=function(i){return new(i||t)};static \u0275cmp=B({type:t,selectors:[["p-overlayBadge"],["p-overlay-badge"],["p-overlaybadge"]],inputs:{styleClass:"styleClass",style:"style",badgeSize:"badgeSize",severity:"severity",value:"value",badgeDisabled:[2,"badgeDisabled","badgeDisabled",_],size:"size"},features:[G([Ji,{provide:Yi,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],ngContentSelectors:zs,decls:3,vars:11,consts:[[3,"pBind"],[3,"pt","styleClass","badgeSize","severity","value","badgeDisabled"]],template:function(i,n){i&1&&(De(),g(0,"div",0),Ce(1),S(2,"p-badge",1),f()),i&2&&(u(n.cx("root")),s("pBind",n.ptm("root")),c(2),xe(n.style),s("pt",n.ptm("pcBadge"))("styleClass",n.styleClass)("badgeSize",n.badgeSize)("severity",n.severity)("value",n.value)("badgeDisabled",n.badgeDisabled))},dependencies:[j,Ge,je,P,w],encapsulation:2,changeDetection:0})}return t})(),Gh=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[Us,P,P]})}return t})();var Xi=`
    .p-radiobutton {
        position: relative;
        display: inline-flex;
        user-select: none;
        vertical-align: bottom;
        width: dt('radiobutton.width');
        height: dt('radiobutton.height');
    }

    .p-radiobutton-input {
        cursor: pointer;
        appearance: none;
        position: absolute;
        top: 0;
        inset-inline-start: 0;
        width: 100%;
        height: 100%;
        padding: 0;
        margin: 0;
        opacity: 0;
        z-index: 1;
        outline: 0 none;
        border: 1px solid transparent;
        border-radius: 50%;
    }

    .p-radiobutton-box {
        display: flex;
        justify-content: center;
        align-items: center;
        border-radius: 50%;
        border: 1px solid dt('radiobutton.border.color');
        background: dt('radiobutton.background');
        width: dt('radiobutton.width');
        height: dt('radiobutton.height');
        transition:
            background dt('radiobutton.transition.duration'),
            color dt('radiobutton.transition.duration'),
            border-color dt('radiobutton.transition.duration'),
            box-shadow dt('radiobutton.transition.duration'),
            outline-color dt('radiobutton.transition.duration');
        outline-color: transparent;
        box-shadow: dt('radiobutton.shadow');
    }

    .p-radiobutton-icon {
        transition-duration: dt('radiobutton.transition.duration');
        background: transparent;
        font-size: dt('radiobutton.icon.size');
        width: dt('radiobutton.icon.size');
        height: dt('radiobutton.icon.size');
        border-radius: 50%;
        backface-visibility: hidden;
        transform: translateZ(0) scale(0.1);
    }

    .p-radiobutton:not(.p-disabled):has(.p-radiobutton-input:hover) .p-radiobutton-box {
        border-color: dt('radiobutton.hover.border.color');
    }

    .p-radiobutton-checked .p-radiobutton-box {
        border-color: dt('radiobutton.checked.border.color');
        background: dt('radiobutton.checked.background');
    }

    .p-radiobutton-checked .p-radiobutton-box .p-radiobutton-icon {
        background: dt('radiobutton.icon.checked.color');
        transform: translateZ(0) scale(1, 1);
        visibility: visible;
    }

    .p-radiobutton-checked:not(.p-disabled):has(.p-radiobutton-input:hover) .p-radiobutton-box {
        border-color: dt('radiobutton.checked.hover.border.color');
        background: dt('radiobutton.checked.hover.background');
    }

    .p-radiobutton:not(.p-disabled):has(.p-radiobutton-input:hover).p-radiobutton-checked .p-radiobutton-box .p-radiobutton-icon {
        background: dt('radiobutton.icon.checked.hover.color');
    }

    .p-radiobutton:not(.p-disabled):has(.p-radiobutton-input:focus-visible) .p-radiobutton-box {
        border-color: dt('radiobutton.focus.border.color');
        box-shadow: dt('radiobutton.focus.ring.shadow');
        outline: dt('radiobutton.focus.ring.width') dt('radiobutton.focus.ring.style') dt('radiobutton.focus.ring.color');
        outline-offset: dt('radiobutton.focus.ring.offset');
    }

    .p-radiobutton-checked:not(.p-disabled):has(.p-radiobutton-input:focus-visible) .p-radiobutton-box {
        border-color: dt('radiobutton.checked.focus.border.color');
    }

    .p-radiobutton.p-invalid > .p-radiobutton-box {
        border-color: dt('radiobutton.invalid.border.color');
    }

    .p-radiobutton.p-variant-filled .p-radiobutton-box {
        background: dt('radiobutton.filled.background');
    }

    .p-radiobutton.p-variant-filled.p-radiobutton-checked .p-radiobutton-box {
        background: dt('radiobutton.checked.background');
    }

    .p-radiobutton.p-variant-filled:not(.p-disabled):has(.p-radiobutton-input:hover).p-radiobutton-checked .p-radiobutton-box {
        background: dt('radiobutton.checked.hover.background');
    }

    .p-radiobutton.p-disabled {
        opacity: 1;
    }

    .p-radiobutton.p-disabled .p-radiobutton-box {
        background: dt('radiobutton.disabled.background');
        border-color: dt('radiobutton.checked.disabled.border.color');
    }

    .p-radiobutton-checked.p-disabled .p-radiobutton-box .p-radiobutton-icon {
        background: dt('radiobutton.icon.disabled.color');
    }

    .p-radiobutton-sm,
    .p-radiobutton-sm .p-radiobutton-box {
        width: dt('radiobutton.sm.width');
        height: dt('radiobutton.sm.height');
    }

    .p-radiobutton-sm .p-radiobutton-icon {
        font-size: dt('radiobutton.icon.sm.size');
        width: dt('radiobutton.icon.sm.size');
        height: dt('radiobutton.icon.sm.size');
    }

    .p-radiobutton-lg,
    .p-radiobutton-lg .p-radiobutton-box {
        width: dt('radiobutton.lg.width');
        height: dt('radiobutton.lg.height');
    }

    .p-radiobutton-lg .p-radiobutton-icon {
        font-size: dt('radiobutton.icon.lg.size');
        width: dt('radiobutton.icon.lg.size');
        height: dt('radiobutton.icon.lg.size');
    }
`;var js=["input"],Gs=`
    ${Xi}

    /* For PrimeNG */
    p-radioButton.ng-invalid.ng-dirty .p-radiobutton-box,
    p-radio-button.ng-invalid.ng-dirty .p-radiobutton-box,
    p-radiobutton.ng-invalid.ng-dirty .p-radiobutton-box {
        border-color: dt('radiobutton.invalid.border.color');
    }
`,qs={root:({instance:t})=>["p-radiobutton p-component",{"p-radiobutton-checked":t.checked,"p-disabled":t.$disabled(),"p-invalid":t.invalid(),"p-variant-filled":t.$variant()==="filled","p-radiobutton-sm p-inputfield-sm":t.size()==="small","p-radiobutton-lg p-inputfield-lg":t.size()==="large"}],box:"p-radiobutton-box",input:"p-radiobutton-input",icon:"p-radiobutton-icon"},eo=(()=>{class t extends J{name="radiobutton";style=Gs;classes=qs;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var to=new Q("RADIOBUTTON_INSTANCE"),Ws={provide:it,useExisting:Pe(()=>no),multi:!0},Qs=(()=>{class t{accessors=[];add(e,i){this.accessors.push([e,i])}remove(e){this.accessors=this.accessors.filter(i=>i[1]!==e)}select(e){this.accessors.forEach(i=>{this.isSameGroup(i,e)&&i[1]!==e&&i[1].writeValue(e.value)})}isSameGroup(e,i){return e[0].control?e[0].control.root===i.control.control.root&&e[1].name()===i.name():!1}static \u0275fac=function(i){return new(i||t)};static \u0275prov=L({token:t,factory:t.\u0275fac,providedIn:"root"})}return t})(),no=(()=>{class t extends Dt{componentName="RadioButton";$pcRadioButton=m(to,{optional:!0,skipSelf:!0})??void 0;bindDirectiveInstance=m(w,{self:!0});onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptms(["host","root"]))}value;tabindex;inputId;ariaLabelledBy;ariaLabel;styleClass;autofocus;binary;variant=A();size=A();onClick=new O;onFocus=new O;onBlur=new O;inputViewChild;$variant=oe(()=>this.variant()||this.config.inputStyle()||this.config.inputVariant());checked;focused;control;_componentStyle=m(eo);injector=m(gt);registry=m(Qs);onInit(){this.control=this.injector.get(ot),this.registry.add(this.control,this)}onChange(e){this.$disabled()||this.select(e)}select(e){this.$disabled()||(this.checked=!0,this.writeModelValue(this.checked),this.onModelChange(this.value),this.registry.select(this),this.onClick.emit({originalEvent:e,value:this.value}))}onInputFocus(e){this.focused=!0,this.onFocus.emit(e)}onInputBlur(e){this.focused=!1,this.onModelTouched(),this.onBlur.emit(e)}focus(){this.inputViewChild.nativeElement.focus()}writeControlValue(e,i){this.checked=this.binary?!!e:e==this.value,i(this.checked),this.cd.markForCheck()}onDestroy(){this.registry.remove(this)}get dataP(){return this.cn({invalid:this.invalid(),checked:this.checked,disabled:this.$disabled(),filled:this.$variant()==="filled",[this.size()]:this.size()})}static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275cmp=B({type:t,selectors:[["p-radioButton"],["p-radiobutton"],["p-radio-button"]],viewQuery:function(i,n){if(i&1&&Me(js,5),i&2){let r;C(r=x())&&(n.inputViewChild=r.first)}},hostVars:5,hostBindings:function(i,n){i&2&&(v("data-p-disabled",n.$disabled())("data-p-checked",n.checked)("data-p",n.dataP),u(n.cx("root")))},inputs:{value:"value",tabindex:[2,"tabindex","tabindex",H],inputId:"inputId",ariaLabelledBy:"ariaLabelledBy",ariaLabel:"ariaLabel",styleClass:"styleClass",autofocus:[2,"autofocus","autofocus",_],binary:[2,"binary","binary",_],variant:[1,"variant"],size:[1,"size"]},outputs:{onClick:"onClick",onFocus:"onFocus",onBlur:"onBlur"},features:[G([Ws,eo,{provide:to,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:4,vars:20,consts:[["input",""],["type","radio",3,"focus","blur","change","checked","pAutoFocus","pBind"],[3,"pBind"]],template:function(i,n){if(i&1){let r=F();g(0,"input",1,0),M("focus",function(d){return h(r),b(n.onInputFocus(d))})("blur",function(d){return h(r),b(n.onInputBlur(d))})("change",function(d){return h(r),b(n.onChange(d))}),f(),g(2,"div",2),S(3,"div",2),f()}i&2&&(u(n.cx("input")),s("checked",n.checked)("pAutoFocus",n.autofocus)("pBind",n.ptm("input")),v("id",n.inputId)("name",n.name())("required",n.required()?"":void 0)("disabled",n.$disabled()?"":void 0)("value",n.modelValue())("aria-labelledby",n.ariaLabelledBy)("aria-label",n.ariaLabel)("aria-checked",n.checked)("tabindex",n.tabindex),c(2),u(n.cx("box")),s("pBind",n.ptm("box")),c(),u(n.cx("icon")),s("pBind",n.ptm("icon")))},dependencies:[j,rt,P,ge,w],encapsulation:2,changeDetection:0})}return t})(),pb=(()=>{class t{static \u0275fac=function(i){return new(i||t)};static \u0275mod=K({type:t});static \u0275inj=W({imports:[no,P,P]})}return t})();var io=`
    .p-menu {
        background: dt('menu.background');
        color: dt('menu.color');
        border: 1px solid dt('menu.border.color');
        border-radius: dt('menu.border.radius');
        min-width: 12.5rem;
    }

    .p-menu-list {
        margin: 0;
        padding: dt('menu.list.padding');
        outline: 0 none;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: dt('menu.list.gap');
    }

    .p-menu-item-content {
        transition:
            background dt('menu.transition.duration'),
            color dt('menu.transition.duration');
        border-radius: dt('menu.item.border.radius');
        color: dt('menu.item.color');
        overflow: hidden;
    }

    .p-menu-item-link {
        cursor: pointer;
        display: flex;
        align-items: center;
        text-decoration: none;
        overflow: hidden;
        position: relative;
        color: inherit;
        padding: dt('menu.item.padding');
        gap: dt('menu.item.gap');
        user-select: none;
        outline: 0 none;
    }

    .p-menu-item-label {
        line-height: 1;
    }

    .p-menu-item-icon {
        color: dt('menu.item.icon.color');
    }

    .p-menu-item.p-focus .p-menu-item-content {
        color: dt('menu.item.focus.color');
        background: dt('menu.item.focus.background');
    }

    .p-menu-item.p-focus .p-menu-item-icon {
        color: dt('menu.item.icon.focus.color');
    }

    .p-menu-item:not(.p-disabled) .p-menu-item-content:hover {
        color: dt('menu.item.focus.color');
        background: dt('menu.item.focus.background');
    }

    .p-menu-item:not(.p-disabled) .p-menu-item-content:hover .p-menu-item-icon {
        color: dt('menu.item.icon.focus.color');
    }

    .p-menu-overlay {
        box-shadow: dt('menu.shadow');
    }

    .p-menu-submenu-label {
        background: dt('menu.submenu.label.background');
        padding: dt('menu.submenu.label.padding');
        color: dt('menu.submenu.label.color');
        font-weight: dt('menu.submenu.label.font.weight');
    }

    .p-menu-separator {
        border-block-start: 1px solid dt('menu.separator.border.color');
    }
`;var Ks=["pMenuItemContent",""],jt=t=>({$implicit:t}),Zs=()=>({exact:!1}),Js=t=>({item:t});function Ys(t,o){t&1&&V(0)}function Xs(t,o){if(t&1&&(g(0,"a",6),p(1,Ys,1,0,"ng-container",7),f()),t&2){let e=l(2),i=Ve(4);u(e.cn(e.cx("itemLink"),e.item==null?null:e.item.linkClass)),s("ngStyle",e.item==null?null:e.item.linkStyle)("target",e.item.target)("pBind",e.getPTOptions("itemLink")),v("title",e.item.title)("href",e.item.url||null,vn)("data-automationid",e.item.automationId)("tabindex",-1),c(),s("ngTemplateOutlet",i)("ngTemplateOutletContext",ce(11,jt,e.item))}}function el(t,o){t&1&&V(0)}function tl(t,o){if(t&1&&(g(0,"a",8),p(1,el,1,0,"ng-container",7),f()),t&2){let e=l(2),i=Ve(4);u(e.cn(e.cx("itemLink"),e.item==null?null:e.item.linkClass)),s("routerLink",e.item.routerLink)("queryParams",e.item.queryParams)("routerLinkActiveOptions",e.item.routerLinkActiveOptions||pt(19,Zs))("ngStyle",e.item==null?null:e.item.linkStyle)("target",e.item.target)("fragment",e.item.fragment)("queryParamsHandling",e.item.queryParamsHandling)("preserveFragment",e.item.preserveFragment)("skipLocationChange",e.item.skipLocationChange)("replaceUrl",e.item.replaceUrl)("state",e.item.state)("pBind",e.getPTOptions("itemLink")),v("data-automationid",e.item.automationId)("tabindex",-1)("title",e.item.title),c(),s("ngTemplateOutlet",i)("ngTemplateOutletContext",ce(20,jt,e.item))}}function nl(t,o){if(t&1&&(R(0),p(1,Xs,2,13,"a",4)(2,tl,2,22,"a",5),z()),t&2){let e=l();c(),s("ngIf",!(e.item!=null&&e.item.routerLink)),c(),s("ngIf",e.item==null?null:e.item.routerLink)}}function il(t,o){}function ol(t,o){t&1&&p(0,il,0,0,"ng-template")}function rl(t,o){if(t&1&&(R(0),p(1,ol,1,0,null,7),z()),t&2){let e=l();c(),s("ngTemplateOutlet",e.itemTemplate)("ngTemplateOutletContext",ce(2,jt,e.item))}}function al(t,o){if(t&1&&S(0,"span",12),t&2){let e=l(2);u(e.cn(e.cx("itemIcon",ce(5,Js,e.item)),e.item.iconClass)),s("pBind",e.getPTOptions("itemIcon"))("ngStyle",e.item.iconStyle),v("data-pc-section","itemicon")}}function sl(t,o){if(t&1&&(g(0,"span",13),le(1),f()),t&2){let e=l(2);u(e.cn(e.cx("itemLabel"),e.item.labelClass)),s("ngStyle",e.item.labelStyle)("pBind",e.getPTOptions("itemLabel")),v("data-pc-section","itemlabel"),c(),he(e.item.label)}}function ll(t,o){if(t&1&&(S(0,"span",14),Xe(1,"safeHtml")),t&2){let e=l(2);u(e.cn(e.cx("itemLabel"),e.item.labelClass)),s("ngStyle",e.item.labelStyle)("innerHTML",Wt(1,6,e.item.label),Gt)("pBind",e.getPTOptions("itemLabel")),v("data-pc-section","itemlabel")}}function cl(t,o){if(t&1&&S(0,"p-badge",15),t&2){let e=l(2);s("styleClass",e.item.badgeStyleClass)("value",e.item.badge)("pt",e.getPTOptions("pcBadge"))("unstyled",e.unstyled())}}function dl(t,o){if(t&1&&p(0,al,1,7,"span",9)(1,sl,2,6,"span",10)(2,ll,2,8,"ng-template",null,1,Ae)(4,cl,1,4,"p-badge",11),t&2){let e=Ve(3),i=l();s("ngIf",i.item.icon),c(),s("ngIf",i.item.escape!==!1)("ngIfElse",e),c(3),s("ngIf",i.item.badge)}}var pl=["start"],ul=["end"],ml=["header"],hl=["item"],bl=["submenuheader"],gl=["list"],fl=["container"],ro=(t,o)=>({item:t,id:o});function _l(t,o){t&1&&V(0)}function yl(t,o){if(t&1){let e=F();g(0,"p-motion",5),M("onBeforeEnter",function(n){h(e);let r=l();return b(r.onOverlayBeforeEnter(n))})("onAfterLeave",function(){h(e);let n=l();return b(n.onOverlayAfterLeave())}),p(1,_l,1,0,"ng-container",6),f()}if(t&2){let e=l(),i=Ve(3);s("visible",e.visible)("appear",e.popup)("options",e.computedMotionOptions()),c(),s("ngTemplateOutlet",i)}}function vl(t,o){t&1&&V(0)}function Cl(t,o){if(t&1&&p(0,vl,1,0,"ng-container",6),t&2){l();let e=Ve(3);s("ngTemplateOutlet",e)}}function xl(t,o){t&1&&V(0)}function wl(t,o){if(t&1&&(g(0,"div",11),p(1,xl,1,0,"ng-container",6),f()),t&2){let e=l(2);u(e.cx("start")),s("pBind",e.ptm("start")),v("data-pc-section","start"),c(),s("ngTemplateOutlet",e.startTemplate??e._startTemplate)}}function Il(t,o){if(t&1&&S(0,"li",15),t&2){let e=l(4);u(e.cx("separator")),s("pBind",e.ptm("separator")),v("data-pc-section","separator")}}function kl(t,o){if(t&1&&(g(0,"span"),le(1),f()),t&2){let e=l(3).$implicit;c(),he(e.label)}}function Tl(t,o){if(t&1&&(S(0,"span",19),Xe(1,"safeHtml")),t&2){let e=l(3).$implicit;s("innerHTML",Wt(1,1,e.label),Gt)}}function Sl(t,o){if(t&1&&(R(0),p(1,kl,2,1,"span",18)(2,Tl,2,3,"ng-template",null,3,Ae),z()),t&2){let e=Ve(3),i=l(2).$implicit;c(),s("ngIf",i.escape!==!1)("ngIfElse",e)}}function El(t,o){t&1&&V(0)}function Bl(t,o){if(t&1&&(g(0,"li",16),p(1,Sl,4,2,"ng-container",10)(2,El,1,0,"ng-container",17),f()),t&2){let e=l(),i=e.$implicit,n=e.index,r=l(3);u(r.cx("submenuLabel")),s("pBind",r.ptm("submenuLabel"))("tooltipOptions",i.tooltipOptions)("pTooltipUnstyled",r.unstyled()),v("data-automationid",i.automationId)("id",r.menuitemId(i,r.id,n))("data-pc-section","submenulabel"),c(),s("ngIf",!r.submenuHeaderTemplate&&!r._submenuHeaderTemplate),c(),s("ngTemplateOutlet",r.submenuHeaderTemplate??r._submenuHeaderTemplate)("ngTemplateOutletContext",ce(11,jt,i))}}function Pl(t,o){if(t&1&&S(0,"li",15),t&2){let e=l(5);u(e.cx("separator")),s("pBind",e.ptm("separator")),v("data-pc-section","separator")}}function Dl(t,o){if(t&1){let e=F();g(0,"li",21),M("onMenuItemClick",function(n){h(e);let r=l(),a=r.$implicit,d=r.index,y=l().index,I=l(3);return b(I.itemClick(n,I.menuitemId(a,I.id,y,d)))}),f()}if(t&2){let e=l(),i=e.$implicit,n=e.index,r=l().index,a=l(3);xe(i.style),u(a.cn(a.cx("item",Ye(17,ro,i,a.menuitemId(i,a.id,r,n))),i==null?null:i.styleClass)),s("pBind",a.ptm("item"))("pMenuItemContent",i)("itemTemplate",a.itemTemplate??a._itemTemplate)("idx",n)("menuitemId",a.menuitemId(i,a.id,r,n))("tooltipOptions",i.tooltipOptions)("pTooltipUnstyled",a.unstyled())("unstyled",a.unstyled()),v("aria-label",a.label(i.label))("data-p-focused",a.isItemFocused(a.menuitemId(i,a.id,r,n)))("data-p-disabled",a.disabled(i.disabled))("aria-disabled",a.disabled(i.disabled))("id",a.menuitemId(i,a.id,r,n))}}function Ml(t,o){if(t&1&&p(0,Pl,1,4,"li",13)(1,Dl,1,20,"li",20),t&2){let e=o.$implicit,i=l().$implicit;s("ngIf",e.separator&&(e.visible!==!1||i.visible!==!1)),c(),s("ngIf",!e.separator&&e.visible!==!1&&(e.visible!==void 0||i.visible!==!1))}}function Ll(t,o){if(t&1&&p(0,Il,1,4,"li",13)(1,Bl,3,13,"li",14)(2,Ml,2,2,"ng-template",12),t&2){let e=o.$implicit;s("ngIf",e.separator&&e.visible!==!1),c(),s("ngIf",!e.separator),c(),s("ngForOf",e.items)}}function Ol(t,o){if(t&1&&p(0,Ll,3,3,"ng-template",12),t&2){let e=l(2);s("ngForOf",e.model)}}function Fl(t,o){if(t&1&&S(0,"li",15),t&2){let e=l(4);u(e.cx("separator")),s("pBind",e.ptm("separator")),v("data-pc-section","separator")}}function Nl(t,o){if(t&1){let e=F();g(0,"li",23),M("onMenuItemClick",function(n){h(e);let r=l(),a=r.$implicit,d=r.index,y=l(3);return b(y.itemClick(n,y.menuitemId(a,y.id,d)))}),f()}if(t&2){let e=l(),i=e.$implicit,n=e.index,r=l(3);u(r.cn(r.cx("item",Ye(16,ro,i,r.menuitemId(i,r.id,n))),i==null?null:i.styleClass)),s("pBind",r.ptm("item"))("pMenuItemContent",i)("itemTemplate",r.itemTemplate??r._itemTemplate)("idx",n)("menuitemId",r.menuitemId(i,r.id,n))("ngStyle",i.style)("tooltipOptions",i.tooltipOptions)("unstyled",r.unstyled())("pTooltipUnstyled",r.unstyled()),v("aria-label",r.label(i.label))("data-p-focused",r.isItemFocused(r.menuitemId(i,r.id,n)))("data-p-disabled",r.disabled(i.disabled))("aria-disabled",r.disabled(i.disabled))("id",r.menuitemId(i,r.id,n))}}function Vl(t,o){if(t&1&&p(0,Fl,1,4,"li",13)(1,Nl,1,19,"li",22),t&2){let e=o.$implicit;s("ngIf",e.separator&&e.visible!==!1),c(),s("ngIf",!e.separator&&e.visible!==!1)}}function Al(t,o){if(t&1&&p(0,Vl,2,2,"ng-template",12),t&2){let e=l(2);s("ngForOf",e.model)}}function Rl(t,o){t&1&&V(0)}function zl(t,o){if(t&1&&(g(0,"div",11),p(1,Rl,1,0,"ng-container",6),f()),t&2){let e=l(2);u(e.cx("end")),s("pBind",e.ptm("end")),v("data-pc-section","end"),c(),s("ngTemplateOutlet",e.endTemplate??e._endTemplate)}}function Hl(t,o){if(t&1){let e=F();g(0,"div",7,1),M("click",function(n){h(e);let r=l();return b(r.onOverlayClick(n))}),p(2,wl,2,5,"div",8),g(3,"ul",9,2),M("focus",function(n){h(e);let r=l();return b(r.onListFocus(n))})("blur",function(n){h(e);let r=l();return b(r.onListBlur(n))})("keydown",function(n){h(e);let r=l();return b(r.onListKeyDown(n))}),p(5,Ol,1,1,null,10)(6,Al,1,1,null,10),f(),p(7,zl,2,5,"div",8),f()}if(t&2){let e=l();xe(e.sx("root")),u(e.cn(e.cx("root"),e.styleClass)),s("ngStyle",e.style)("pBind",e.ptm("root")),v("id",e.id)("data-p",e.dataP),c(2),s("ngIf",e.startTemplate??e._startTemplate),c(),u(e.cx("list")),s("pBind",e.ptm("list")),v("id",e.id+"_list")("tabindex",e.getTabIndexValue())("data-pc-section","menu")("aria-activedescendant",e.activedescendant())("aria-label",e.ariaLabel)("aria-labelledBy",e.ariaLabelledBy),c(2),s("ngIf",e.hasSubMenu()),c(),s("ngIf",!e.hasSubMenu()),c(),s("ngIf",e.endTemplate??e._endTemplate)}}var $l={root:({instance:t})=>({position:t.popup?"absolute":"relative"})},Ul={root:({instance:t})=>["p-menu p-component",{"p-menu-overlay":t.popup}],start:"p-menu-start",list:"p-menu-list",submenuLabel:"p-menu-submenu-label",separator:"p-menu-separator",end:"p-menu-end",item:({instance:t,item:o,id:e})=>["p-menu-item",{"p-focus":t.focusedOptionId()&&e===t.focusedOptionId(),"p-disabled":t.disabled(o.disabled)},o.styleClass],itemContent:"p-menu-item-content",itemLink:"p-menu-item-link",itemIcon:({item:t})=>["p-menu-item-icon",t.icon,t.iconClass],itemLabel:"p-menu-item-label"},Ut=(()=>{class t extends J{name="menu";style=io;classes=Ul;inlineStyles=$l;static \u0275fac=(()=>{let e;return function(n){return(e||(e=T(t)))(n||t)}})();static \u0275prov=L({token:t,factory:t.\u0275fac})}return t})();var oo=new Q("MENU_INSTANCE"),ao=(()=>{class t{platformId;sanitizer;constructor(e,i){this.platformId=e,this.sanitizer=i}transform(e){return!e||!we(this.platformId)?e:this.sanitizer.bypassSecurityTrustHtml(e)}static \u0275fac=function(i){return new(i||t)(Ne(ft,16),Ne(En,16))};static \u0275pipe=Cn({name:"safeHtml",type:t,pure:!0})}return t})(),jl=(()=>{class t extends te{item;itemTemplate;menuitemId=A("");idx=A(0);onMenuItemClick=new O;menu;_componentStyle=m(Ut);hostName="Menu";constructor(e){super(),this.menu=e}onItemClick(e,i){this.onMenuItemClick.emit({originalEvent:e,item:i})}getPTOptions(e){return this.menu.getPTOptions(e,this.item,this.idx(),this.menuitemId())}static \u0275fac=function(i){return new(i||t)(Ne(Pe(()=>Gl)))};static \u0275cmp=B({type:t,selectors:[["","pMenuItemContent",""]],inputs:{item:[0,"pMenuItemContent","item"],itemTemplate:"itemTemplate",menuitemId:[1,"menuitemId"],idx:[1,"idx"]},outputs:{onMenuItemClick:"onMenuItemClick"},features:[G([Ut]),E],attrs:Ks,decls:5,vars:6,consts:[["itemContent",""],["htmlLabel",""],[3,"click","pBind"],[4,"ngIf"],["pRipple","",3,"class","ngStyle","target","pBind",4,"ngIf"],["routerLinkActive","p-menu-item-link-active","pRipple","",3,"routerLink","queryParams","routerLinkActiveOptions","class","ngStyle","target","fragment","queryParamsHandling","preserveFragment","skipLocationChange","replaceUrl","state","pBind",4,"ngIf"],["pRipple","",3,"ngStyle","target","pBind"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],["routerLinkActive","p-menu-item-link-active","pRipple","",3,"routerLink","queryParams","routerLinkActiveOptions","ngStyle","target","fragment","queryParamsHandling","preserveFragment","skipLocationChange","replaceUrl","state","pBind"],[3,"class","pBind","ngStyle",4,"ngIf"],[3,"class","ngStyle","pBind",4,"ngIf","ngIfElse"],[3,"styleClass","value","pt","unstyled",4,"ngIf"],[3,"pBind","ngStyle"],[3,"ngStyle","pBind"],[3,"ngStyle","innerHTML","pBind"],[3,"styleClass","value","pt","unstyled"]],template:function(i,n){if(i&1){let r=F();g(0,"div",2),M("click",function(d){return h(r),b(n.onItemClick(d,n.item))}),p(1,nl,3,2,"ng-container",3)(2,rl,2,4,"ng-container",3)(3,dl,5,4,"ng-template",null,0,Ae),f()}i&2&&(u(n.cx("itemContent")),s("pBind",n.getPTOptions("itemContent")),v("data-pc-section","content"),c(),s("ngIf",!n.itemTemplate),c(),s("ngIf",n.itemTemplate))},dependencies:[j,de,pe,Re,Zt,Bn,Pn,at,on,w,Ge,je,P,ge,ao],encapsulation:2})}return t})(),Gl=(()=>{class t extends te{overlayService;componentName="Menu";model;popup;style;styleClass;autoZIndex=!0;baseZIndex=0;showTransitionOptions=".12s cubic-bezier(0, 0, 0.2, 1)";hideTransitionOptions=".1s linear";ariaLabel;ariaLabelledBy;id;tabindex=0;appendTo=A(void 0);motionOptions=A(void 0);computedMotionOptions=oe(()=>Se(Se({},this.ptm("motion")),this.motionOptions()));onShow=new O;onHide=new O;onBlur=new O;onFocus=new O;listViewChild=Kt("list");containerViewChild=Kt("container");$appendTo=oe(()=>this.appendTo()||this.config.overlayAppendTo());container;scrollHandler;documentClickListener;documentResizeListener;preventDocumentDefault;target;visible;focusedOptionId=oe(()=>this.focusedOptionIndex()!==-1?this.focusedOptionIndex():null);focusedOptionIndex=dt(-1);selectedOptionIndex=dt(-1);focused=!1;overlayVisible=!1;$pcMenu=m(oo,{optional:!0,skipSelf:!0})??void 0;_componentStyle=m(Ut);bindDirectiveInstance=m(w,{self:!0});onAfterViewChecked(){this.bindDirectiveInstance.setAttrs(this.ptm("host"))}constructor(e){super(),this.overlayService=e,this.id=this.id||nn("pn_id_")}getPTOptions(e,i,n,r){return this.ptm(e,{context:{item:i,index:n,focused:this.isItemFocused(r),disabled:this.disabled(i.disabled)}})}toggle(e){this.visible?this.hide():this.show(e),this.preventDocumentDefault=!0}show(e){this.container&&!this.overlayVisible&&(this.container=void 0),this.target=e.currentTarget,this.visible=!0,this.preventDocumentDefault=!0,this.overlayVisible=!0,this.cd.markForCheck()}onInit(){this.popup||this.bindDocumentClickListener()}startTemplate;_startTemplate;endTemplate;_endTemplate;headerTemplate;_headerTemplate;itemTemplate;_itemTemplate;submenuHeaderTemplate;_submenuHeaderTemplate;templates;onAfterContentInit(){this.templates?.forEach(e=>{switch(e.getType()){case"start":this._startTemplate=e.template;break;case"end":this._endTemplate=e.template;break;case"item":this._itemTemplate=e.template;break;case"submenuheader":this._submenuHeaderTemplate=e.template;break;default:this._itemTemplate=e.template;break}})}getTabIndexValue(){return this.tabindex!==void 0?this.tabindex.toString():null}onOverlayBeforeEnter(e){if(this.container=e.element,this.container){let i=Mn(this.containerViewChild()?.nativeElement);Yt(this.container,{width:i+"px"}),Yt(this.container,{position:"absolute",top:"0"}),this.appendOverlay(),this.moveOnTop(),this.$attrSelector&&this.container?.setAttribute(this.$attrSelector,""),this.bindDocumentClickListener(),this.bindDocumentResizeListener(),this.bindScrollListener(),Dn(this.container,this.target),Le(this.listViewChild()?.nativeElement),this.onShow.emit({})}}onOverlayAfterLeave(){this.restoreOverlayAppend(),this.onOverlayHide(),this.onHide.emit({})}appendOverlay(){this.$appendTo()&&this.$appendTo()!=="self"&&(this.$appendTo()==="body"?ze(this.document.body,this.container):ze(this.$appendTo(),this.container))}restoreOverlayAppend(){this.container&&this.$appendTo()!=="self"&&ze(this.el.nativeElement,this.container)}moveOnTop(){this.autoZIndex&&Ie.set("menu",this.container,this.baseZIndex+this.config.zIndex.menu)}hide(){this.visible=!1,this.overlayVisible=!1,this.cd.markForCheck()}onWindowResize(){this.visible&&!Nn()&&this.hide()}menuitemId(e,i,n,r){return e?.id??`${i}_${n}${r!==void 0?"_"+r:""}`}isItemFocused(e){return this.focusedOptionId()===e}label(e){return typeof e=="function"?e():e}disabled(e){return typeof e=="function"?e():typeof e>"u"?!1:e}activedescendant(){return this.focused?this.focusedOptionId():void 0}onListFocus(e){this.focused||(this.focused=!0,!this.popup&&this.changeFocusedOptionIndex(0),this.onFocus.emit(e))}onListBlur(e){this.focused&&(this.focused=!1,this.changeFocusedOptionIndex(-1),this.selectedOptionIndex.set(-1),this.focusedOptionIndex.set(-1),this.onBlur.emit(e))}onListKeyDown(e){switch(e.code){case"ArrowDown":this.onArrowDownKey(e);break;case"ArrowUp":this.onArrowUpKey(e);break;case"Home":this.onHomeKey(e);break;case"End":this.onEndKey(e);break;case"Enter":this.onEnterKey(e);break;case"NumpadEnter":this.onEnterKey(e);break;case"Space":this.onSpaceKey(e);break;case"Escape":case"Tab":this.popup&&(Le(this.target),this.hide()),this.overlayVisible&&this.hide();break;default:break}}onArrowDownKey(e){let i=this.findNextOptionIndex(this.focusedOptionIndex());this.changeFocusedOptionIndex(i),e.preventDefault()}onArrowUpKey(e){if(e.altKey&&this.popup)Le(this.target),this.hide(),e.preventDefault();else{let i=this.findPrevOptionIndex(this.focusedOptionIndex());this.changeFocusedOptionIndex(i),e.preventDefault()}}onHomeKey(e){this.changeFocusedOptionIndex(0),e.preventDefault()}onEndKey(e){this.changeFocusedOptionIndex(ut(this.containerViewChild()?.nativeElement,'li[data-pc-section="item"][data-p-disabled="false"]').length-1),e.preventDefault()}onEnterKey(e){let i=Tt(this.containerViewChild()?.nativeElement,`li[id="${`${this.focusedOptionIndex()}`}"]`),n=i&&(Tt(i,'[data-pc-section="itemlink"]')||Tt(i,"a,button"));this.popup&&Le(this.target),n?n.click():i&&i.click(),e.preventDefault()}onSpaceKey(e){this.onEnterKey(e)}findNextOptionIndex(e){let n=[...ut(this.containerViewChild()?.nativeElement,'li[data-pc-section="item"][data-p-disabled="false"]')].findIndex(r=>r.id===e);return n>-1?n+1:0}findPrevOptionIndex(e){let n=[...ut(this.containerViewChild()?.nativeElement,'li[data-pc-section="item"][data-p-disabled="false"]')].findIndex(r=>r.id===e);return n>-1?n-1:0}changeFocusedOptionIndex(e){let i=ut(this.containerViewChild()?.nativeElement,'li[data-pc-section="item"][data-p-disabled="false"]');if(i.length>0){let n=e>=i.length?i.length-1:e<0?0:e;n>-1&&this.focusedOptionIndex.set(i[n].getAttribute("id"))}}itemClick(e,i){let{originalEvent:n,item:r}=e;if(this.focused||(this.focused=!0,this.onFocus.emit()),r.disabled){n.preventDefault();return}!r.url&&!r.routerLink&&n.preventDefault(),r.command&&r.command({originalEvent:n,item:r}),this.popup&&this.hide(),!this.popup&&this.focusedOptionIndex()!==i&&this.focusedOptionIndex.set(i)}onOverlayClick(e){this.popup&&this.overlayService.add({originalEvent:e,target:this.el.nativeElement}),this.preventDocumentDefault=!0}bindDocumentClickListener(){if(!this.documentClickListener&&we(this.platformId)){let e=this.el?this.el.nativeElement.ownerDocument:"document";this.documentClickListener=this.renderer.listen(e,"click",i=>{let n=this.containerViewChild()?.nativeElement&&!this.containerViewChild()?.nativeElement.contains(i.target),r=!(this.target&&(this.target===i.target||this.target.contains(i.target)));!this.popup&&n&&r&&this.onListBlur(i),this.preventDocumentDefault&&this.overlayVisible&&n&&r&&(this.hide(),this.preventDocumentDefault=!1)})}}unbindDocumentClickListener(){this.documentClickListener&&(this.documentClickListener(),this.documentClickListener=null)}bindDocumentResizeListener(){if(!this.documentResizeListener&&we(this.platformId)){let e=this.document.defaultView;this.documentResizeListener=this.renderer.listen(e,"resize",this.onWindowResize.bind(this))}}unbindDocumentResizeListener(){this.documentResizeListener&&(this.documentResizeListener(),this.documentResizeListener=null)}bindScrollListener(){!this.scrollHandler&&we(this.platformId)&&(this.scrollHandler=new Xn(this.target,()=>{this.visible&&this.hide()})),this.scrollHandler?.bindScrollListener()}unbindScrollListener(){this.scrollHandler&&(this.scrollHandler.unbindScrollListener(),this.scrollHandler=null)}onOverlayHide(){this.unbindDocumentClickListener(),this.unbindDocumentResizeListener(),this.unbindScrollListener(),this.preventDocumentDefault=!1,this.cd.destroyed||(this.target=null),this.container&&(this.autoZIndex&&Ie.clear(this.container),this.container=void 0)}onDestroy(){this.popup&&(this.scrollHandler&&(this.scrollHandler.destroy(),this.scrollHandler=null),this.container&&(this.autoZIndex&&Ie.clear(this.container),this.container=void 0),this.restoreOverlayAppend(),this.onOverlayHide()),this.popup||this.unbindDocumentClickListener()}hasSubMenu(){return this.model?.some(e=>e.items)??!1}isItemHidden(e){return e.separator?e.visible===!1||e.items&&e.items.some(i=>i.visible!==!1):e.visible===!1}get dataP(){return this.cn({popup:this.popup})}static \u0275fac=function(i){return new(i||t)(Ne($n))};static \u0275cmp=B({type:t,selectors:[["p-menu"]],contentQueries:function(i,n,r){if(i&1&&ue(r,pl,4)(r,ul,4)(r,ml,4)(r,hl,4)(r,bl,4)(r,me,4),i&2){let a;C(a=x())&&(n.startTemplate=a.first),C(a=x())&&(n.endTemplate=a.first),C(a=x())&&(n.headerTemplate=a.first),C(a=x())&&(n.itemTemplate=a.first),C(a=x())&&(n.submenuHeaderTemplate=a.first),C(a=x())&&(n.templates=a)}},viewQuery:function(i,n){i&1&&xn(n.listViewChild,gl,5)(n.containerViewChild,fl,5),i&2&&qt(2)},inputs:{model:"model",popup:[2,"popup","popup",_],style:"style",styleClass:"styleClass",autoZIndex:[2,"autoZIndex","autoZIndex",_],baseZIndex:[2,"baseZIndex","baseZIndex",H],showTransitionOptions:"showTransitionOptions",hideTransitionOptions:"hideTransitionOptions",ariaLabel:"ariaLabel",ariaLabelledBy:"ariaLabelledBy",id:"id",tabindex:[2,"tabindex","tabindex",H],appendTo:[1,"appendTo"],motionOptions:[1,"motionOptions"]},outputs:{onShow:"onShow",onHide:"onHide",onBlur:"onBlur",onFocus:"onFocus"},features:[G([Ut,{provide:oo,useExisting:t},{provide:Y,useExisting:t}]),Z([w]),E],decls:4,vars:1,consts:[["sharedcontent",""],["container",""],["list",""],["htmlSubmenuLabel",""],["name","p-anchored-overlay",3,"visible","appear","options"],["name","p-anchored-overlay",3,"onBeforeEnter","onAfterLeave","visible","appear","options"],[4,"ngTemplateOutlet"],[3,"click","ngStyle","pBind"],[3,"class","pBind",4,"ngIf"],["role","menu",3,"focus","blur","keydown","pBind"],[4,"ngIf"],[3,"pBind"],["ngFor","",3,"ngForOf"],["role","separator",3,"class","pBind",4,"ngIf"],["pTooltip","","role","none",3,"class","pBind","tooltipOptions","pTooltipUnstyled",4,"ngIf"],["role","separator",3,"pBind"],["pTooltip","","role","none",3,"pBind","tooltipOptions","pTooltipUnstyled"],[4,"ngTemplateOutlet","ngTemplateOutletContext"],[4,"ngIf","ngIfElse"],[3,"innerHTML"],["pTooltip","","role","menuitem",3,"class","pBind","pMenuItemContent","itemTemplate","idx","menuitemId","style","tooltipOptions","pTooltipUnstyled","unstyled","onMenuItemClick",4,"ngIf"],["pTooltip","","role","menuitem",3,"onMenuItemClick","pBind","pMenuItemContent","itemTemplate","idx","menuitemId","tooltipOptions","pTooltipUnstyled","unstyled"],["pTooltip","","role","menuitem",3,"class","pBind","pMenuItemContent","itemTemplate","idx","menuitemId","ngStyle","tooltipOptions","unstyled","pTooltipUnstyled","onMenuItemClick",4,"ngIf"],["pTooltip","","role","menuitem",3,"onMenuItemClick","pBind","pMenuItemContent","itemTemplate","idx","menuitemId","ngStyle","tooltipOptions","unstyled","pTooltipUnstyled"]],template:function(i,n){i&1&&(ae(0,yl,2,4,"p-motion",4)(1,Cl,1,1,"ng-container"),p(2,Hl,8,21,"ng-template",null,0,Ae)),i&2&&se(n.popup?0:1)},dependencies:[j,Ct,de,pe,Re,Zt,jl,on,ai,w,Ge,P,ge,Ot,oi,ao],encapsulation:2,changeDetection:0})}return t})();export{Oe as a,nm as b,im as c,om as d,rm as e,am as f,sm as g,lm as h,cm as i,Ri as j,zi as k,dm as l,nc as m,bc as n,gi as o,_i as p,sd as q,vi as r,Ft as s,_c as t,U as u,Hi as v,ci as w,di as x,je as y,Ge as z,ln as A,Wm as B,Rs as C,Eh as D,Us as E,Gh as F,Fd as G,an as H,Si as I,Bp as J,Fi as K,tu as L,Ni as M,no as N,pb as O,sn as P,$t as Q,Ai as R,ao as S,Gl as T};
