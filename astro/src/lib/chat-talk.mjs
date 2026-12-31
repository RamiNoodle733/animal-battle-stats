// What people write in a stream's chat all day long, in the languages that turn up there. None of it is an answer: without this list "come on" was
// a common toad and "chart" a Polish greyhound. A name that is made of such words still counts when it is spelled out ("sea star").
// Written the way flat() in rare.mjs leaves a line: small letters, no accents.
const WORDS = `the be to of and in that have it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what
so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then
now look only come its over think also back after use two how our work first well way even new want because any these give day most us is was are were
been has had did said got made went came put let man men guy guys girl boy kid kids bro dude sis mom dad mum friend fan fans chat stream streamer live
video game games play player playing again win wins won winner lose lost loser score point points level start stop end begin next last top best worst
better worse big small fast slow easy hard fun funny cool nice great awesome amazing epic cute sad mad happy bored boring lame weird crazy wild insane
real fake true false right wrong left yes yeah yep nope nah maybe ok okay sure fine thanks thank please sorry hello hi hey yo sup bye cya later
welcome lol lmao rofl xd haha hehe hihi omg wtf wow damn dang bruh fr ngl tbh idk idc imo btw asap afk brb gg ggs wp ez rip w l dub sus cap based
cringe mid goated slay drip vibe rizz gyatt sigma ohio skibidi fanum tax aura npc bot ai robot code music song sound voice mic loud quiet mute color
blue red green black white yellow orange purple pink gold silver brown grey car jeep truck bus bike road street drive driving driver ride gas speed
mile miles map world earth country city town house home school job money cash free cost buy sell shop store food eat eating drink water fire ice snow
rain sun star stars sky night morning today tomorrow yesterday week month hour minute second 2nd number letter word name names question answer correct
type typing write read talk speak listen watch watching saw looking subscribe subbed sub liked follow share comment link google site website app phone
pc xbox ps5 switch roblox minecraft fortnite youtube twitch tiktok india brazil mexico usa america canada uk england france germany spain italy poland
russia japan korea china indonesia philippines vietnam pakistan bangladesh nigeria kenya egypt morocco algeria texas california florida london paris
halo selam merhaba salam assalamualaikum namaste que quien porque donde bueno vamos dale gracias si ja ya oui non merci danke bitte ciao grazie prego
obrigado sim nao ola eae salve privet da net spasibo tak nie dzieki czesc evet hayir iya tidak apa bang kak bhai kya nahi haan accha po opo kuya ate
lods idol oh ah eh uh hmm mhm aye ayo yooo broo same u ur hint help skip restart reset more faster something nothing anything everything someone
nobody anyone rate ratio chart bar carry mark march may april dec jan mon tue sat sam max leo alex john mike anna emma lucas david daniel maria jose
ali omar ahmed fatima kevin brian ryan justin tyler como para pero muy mas menos este esta esto ese esa eso uno una unos dos tres cuatro cinco soy
eres somos son estoy estas quiero puede puedo hacer hace jugar juego jugando nombre cuando amigo amigos hermano adios saludos mundo casa nada todo
todos nadie alguien siempre nunca ahora luego hoy ayer noche dia buenas buenos dias tardes noches estan aqui alli claro vale venga jaja jajaja jejeje
voce voces tem muito mais isso esse essa aquilo jogo jogar jogando nome onde quando irmao mano cara gente legal bom noite tarde agora depois hoje
ontem sempre kkk kkkk rsrs manda je tu il elle nous vous ils moi toi lui ma mes ton ta tes est sont suis pas plus trop bien mal jeu jouer nom ou quand
ami frere salut bonsoir mdr ptdr cest quoi pourquoi ich du er sie wir ihr mein dein sein und oder aber nicht kein ist sind bin hast haben spiel
spielen wo wann freund bruder hallo tschuss gut schlecht warum wieso alter digga krass geil mega stai bene male gioco giocare amico fratello perche
sono sei siamo bello ada yang dan ini itu saya kamu aku kita kami mereka bukan sudah belum mau bisa main nama siapa dimana kapan kenapa bagaimana
teman kakak gan wkwk wkwkwk mantap keren semua hai kaise kaha kab kyu dost mera tera mujhe tum aap khel naam thik yaar pagal ben sen biz siz bu su o
ne nerede nasil neden kim oyun isim arkadas kardes tamam guzel iyi kotu ana anta inta huwa hiya nahnu shu wesh habibi yalla shukran marhaba ahlan
wallah inshallah mashallah ako ikaw siya tayo sila hindi oo salamat kumusta laro pangalan saan kailan bakit jestem jestes jest gra grac imie gdzie
kiedy kolega brat czemu dlaczego dobry dobra zly siema elo hej ty ona vy oni igra imya gde kogda drug pochemu horosho ploho poka bruv innit mate lads
lad fella peeps yall gonna wanna gotta kinda sorta aint cant dont wont isnt arent wasnt didnt doesnt couldnt shouldnt im ive id ill youre theyre thats
whats whos hows wheres lets really very much many little few lot lots bit part whole half full empty open close closed high low long short tall deep
wide thin thick heavy light dark bright hot cold warm dry wet clean dirty old young different every each both either neither another own such still
already ever never always often sometimes almost enough quite rather too once twice around away here near far inside outside above below under between
run running walk walking jump jumping sit stand sleep sleeping fight fighting hit kick punch kill killed die died dead alive born grow flying swim
swimming climb fall falling drop throw catch hold pull push hide seek find found keep kept leave stay call called ask asked tell told try tried need
needed wanted love loved hate hated hope wish feel felt thought knew mean meant believe remember forget understand learn teach mother father brother
sister daughter baby child children person human teacher doctor police army king queen prince princess boss master lord sir lady head face eye eyes
ear ears nose mouth teeth tooth hair hand hands arm arms leg legs foot feet body blood bone heart brain skin tail wing wings horn horns claw claws
table chair door window wall floor roof room bed box bag cup plate knife fork spoon bottle glass paper book pen pencil clock ring hat shirt shoe shoes
pants dress coat pizza burger fries rice bread cheese milk egg eggs meat apple banana cake cookie candy chocolate sugar salt soup tea coffee juice
soda soccer basketball baseball tennis golf hockey boxing team ball goal race racing champion spring summer winter wind storm cloud sea ocean river
lake beach island mountain hill forest jungle desert field farm garden tree grass flower leaf wood rock stone sand north south east west europe africa
asia australia antarctica peru chile cuba iran iraq syria jordan greece sweden norway finland denmark ireland scotland portugal ukraine romania
hungary czech austria switzerland belgium netherlands three four five six seven eight nine ten hundred thousand million billion zero third gz tysm np
gj nt wtv nvm rn irl smh istg icl pmo tho cuz coz bcuz pls plz sry ofc obv def prolly lowkey highkey deadass frfr yuh test testing lag lagging laggy
glitch broken fix fixed update hack hacker hacks cheat cheater admin owner bots spam spamming followers viewers viewer offline online`;
const PHRASES = 'come on|come here|no way|no se|apa ini|halo bang|hola amigos|por favor|tudo bem|what is that|who is this|where are you from|how are you|i like it|so cool|its so good|too easy|too hard|what the|oh my|oh no|lets go|go go|let me in|i know|i dont know|me too|im new|new here|hi chat|say hi|say my name|can you see me|pin me|mod me|add me|is it live|is this real|are you a bot|what is the answer|give hint|help me|next question|change it|slow down|the car|that car|cool car|red car|a car';

export const TALK = new Set([...WORDS.split(/\s+/), ...PHRASES.split('|')]);
