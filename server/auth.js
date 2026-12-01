import * as oidc from "openid-client";
const issuer="https://accounts.pixile.co/pixile", origin="https://study.pixile.co", callback=origin+"/auth/pixile/callback";
const random=oidc.randomState;
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");
const cookie=(r,n)=>r.headers.get("cookie")?.split(/;\s*/).find(c=>c.startsWith(n+"="))?.slice(n.length+1)||"";
const set=(name,value,age)=>name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const sql=(env,q,...args)=>env.DB.prepare(q).bind(...args);
function reply(body,status,headers={}){return new Response(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'",...headers}})}
export async function studyOwner(r,env){const session=cookie(r,"__Host-study");if(session){const row=await sql(env,"SELECT owner FROM study_session WHERE digest=? AND expires>?",await hash(session),Date.now()).first();if(row)return row.owner}return r.headers.get("oai-authenticated-user-id")}
export async function auth(r,env){
 const url=new URL(r.url),path=url.pathname;
 if(url.origin!==origin)return reply(null,302,{Location:origin+"/"});
 if(path==="/auth/pixile/link"&&r.method==="GET")return reply('<h1>Link your Pixile Account</h1><p>Authorize the Pixile Account you choose to access your current Study workspace and progress.</p><form method="post"><button>Authorize account linking</button></form><a href="/#Settings">Cancel</a>',200,{"Content-Type":"text/html; charset=utf-8"});
 if(path==="/auth/logout"&&r.method==="POST"&&r.headers.get("origin")===origin){await sql(env,"DELETE FROM study_session WHERE digest=?",await hash(cookie(r,"__Host-study"))).run();return reply(null,303,{Location:"/","Set-Cookie":set("__Host-study","",0),"Clear-Site-Data":'"storage", "cache"'})}
 const link=path==="/auth/pixile/link";
 if(link&&(r.method!=="POST"||r.headers.get("origin")!==origin))return reply("Authorization required.",403);
 if(!link&&(!["/auth/pixile/start","/auth/pixile/callback"].includes(path)||r.method!=="GET"))return reply("Unavailable.",404);
 if(!env.PIXILE_STUDY_CLIENT_ID||!env.PIXILE_STUDY_CLIENT_SECRET)return reply("Pixile sign-in is awaiting server configuration.",503);
 try{
 const config=await oidc.discovery(new URL(issuer),env.PIXILE_STUDY_CLIENT_ID,{client_secret:env.PIXILE_STUDY_CLIENT_SECRET},oidc.ClientSecretBasic(env.PIXILE_STUDY_CLIENT_SECRET),{algorithm:"oidc"});
 oidc.enableNonRepudiationChecks(config);
 if(path!=="/auth/pixile/callback"){
 const owner=link?await studyOwner(r,env):null;if(link&&!owner)return reply("Sign into your existing Study workspace before linking.",403);
 const state=random(),browser=random(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier(),target=new URL(url.searchParams.get("return_to")||"/",origin);
 const safe=target.origin===origin&&target.pathname==="/"?target.pathname+target.search+target.hash:"/";
 await sql(env,"DELETE FROM study_login WHERE expires<=?",Date.now()).run();
 await sql(env,"INSERT INTO study_login VALUES(?,?,?,?,?,?,?)",state,await hash(browser),nonce,verifier,link?"/#Settings":safe,owner,Date.now()+600000).run();
 const dest=oidc.buildAuthorizationUrl(config,{redirect_uri:callback,scope:"openid profile",response_type:"code",state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:"S256",...(link?{prompt:"login"}:{})});
 return reply(null,302,{Location:dest.href,"Set-Cookie":set("__Host-study-login",browser,600)})}
 const tx=await sql(env,"DELETE FROM study_login WHERE state=? AND browser=? AND expires>? RETURNING *",url.searchParams.get("state")||"",await hash(cookie(r,"__Host-study-login")),Date.now()).first();
 if(!tx||tx.owner&&tx.owner!==await studyOwner(r,env))return reply("Sign-in expired. Restart from Study.",403);
 const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:tx.verifier,expectedState:tx.state,expectedNonce:tx.nonce,idTokenExpected:true}),claims=tokens.claims();
 if(claims?.iss!==issuer||typeof claims.sub!=="string"||!claims.sub||claims.exp<=Date.now()/1000)return reply("Invalid identity.",403);
 const candidate=tx.owner||"pixile:"+crypto.randomUUID();
 await sql(env,"INSERT OR IGNORE INTO study_identity VALUES(?,?,?)",issuer,claims.sub,candidate).run();
 const mapping=await sql(env,"SELECT owner FROM study_identity WHERE issuer=? AND subject=?",issuer,claims.sub).first();
 if(!mapping||tx.owner&&mapping.owner!==tx.owner)return reply("Account linking conflicts with an existing association.",409);
 const session=random();await sql(env,"INSERT INTO study_session VALUES(?,?,?)",await hash(session),mapping.owner,Date.now()+604800000).run();
 const response=reply(null,303,{Location:tx.target,"Set-Cookie":set("__Host-study",session,604800)});response.headers.append("Set-Cookie",set("__Host-study-login","",0));return response;
 }catch{return reply("Pixile sign-in could not be completed. Return to Study and try again.",400)}
}
