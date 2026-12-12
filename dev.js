// Local testing only (npm run dev). Vercel runs app.js directly and serves public/ from its CDN.
const express=require("express"),path=require("path"),app=require("./app");
app.use(express.static(path.join(__dirname,"public")));
app.listen(+process.env.PORT||3000,()=>console.log("Dev server: http://localhost:"+(process.env.PORT||3000)));
