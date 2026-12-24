import fs from 'node:fs'
const root=key=>{
 const u=new URL(process.env[key])
 if(u.protocol!=='https:'||u.username||u.password||u.origin!==process.env[key])throw Error('Origine HTTPS requise pour '+key)
 return u.origin
}
const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8')
const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const values=['TRACKS','CLUES','ART','CUES','PACK','LANGS','LINKS','QUIZZES']
let game=read('jeu.template.html')
for(const k of values){
 if(!(k in data))throw Error('Champ requis '+k)
 game=game.replace('%%'+k+'%%',()=>JSON.stringify(data[k]).replace(/</g,'\\u003c'))
}
if(!data.MEDIA_PATHS.every(p=>/^\/(?:piste-\d+\.mp3|extrait-\d+\.mp3|visuel-\d+\.jpg)$/.test(p)))throw Error('Chemin inattendu')
const out='const mediaPaths=new Set('+JSON.stringify(data.MEDIA_PATHS)+')\nconst loginPage='+JSON.stringify(read('connexion.html'))+'\nconst gamePage='+JSON.stringify(game)+'\nconst mediaRoot='+JSON.stringify(root('MEDIA_ROOT'))+'\nconst publicRoot='+JSON.stringify(root('PUBLIC_ROOT'))+'\n'+read('serveur.mjs')
fs.mkdirSync('dist/server',{recursive:true})
fs.writeFileSync('dist/server/index.js',out)
