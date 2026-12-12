// Local development only. On Vercel the app runs from api/index.js
const express=require("express"),path=require("path"),app=require("./app");
app.use(express.static(path.join(__dirname,"public")));
app.listen(+process.env.PORT||3000,()=>console.log("NPCraft dev server on http://localhost:"+(process.env.PORT||3000)));
