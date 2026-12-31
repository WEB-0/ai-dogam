/* 글꼴 파일을 줄인다.
   node tools/fonts.mjs          만드는 동안 쓸 글꼴: 한글 2350자를 모두 담아 static/fonts 에 둔다 (이미 있으면 그대로)
   node tools/fonts.mjs build    다 만든 사이트(build 폴더)에 실제로 나오는 글자만 남긴다 */
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const root = path.resolve(import.meta.dirname, '..');
const FONTS = [
	{ name: 'pretendard', src: 'node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2', wght: { min: 400, max: 700 } },
	{ name: 'hahmlet', src: 'tools/fonts-src/Hahmlet.ttf', wght: { min: 600, max: 700 } }
];
const make = async (font, set, target, axes) => {
	const buf = await subsetFont(fs.readFileSync(path.join(root, font.src)), [...set].sort().join(''), { targetFormat: 'woff2', ...(axes && { variationAxes: { wght: font.wght } }) });
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.writeFileSync(target, buf);
	console.log(`${font.name}: ${set.size}자, ${(buf.length / 1024).toFixed(0)} KB`);
};
const walk = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
const latin = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + ' ·…–—‘’“”→←↑↓↔×÷±−≤≥≠≈∞√∑∏∂∇∈∉∩∪αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ₀₁₂₃₄₅₆₇₈₉²³°′″‖●○■□▲△◆◇★☆✓✗①②③④⑤⑥⑦⑧⑨';
const hangul = () => { const kr = new TextDecoder('euc-kr'); let all = ''; for (let a = 0xb0; a <= 0xc8; a++) for (let b = 0xa1; b <= 0xfe; b++) all += kr.decode(new Uint8Array([a, b])); return all; };
/* 독자가 직접 쓰는 글자도 같은 글꼴로 보이도록 자주 쓰는 한글은 늘 넣는다 */
const common = '가각간갈감갑값갓강갖같갚개객갱거걱건걸검겁것겉게겨격견결겹경곁계고곡곤골곰곱곳공과관광괜괴교구국군굳굴굵굶굽궁권귀규균그극근글금급긋긍기긴길김깊까깎깐깔깜깝깡깨꺼꺾껌껍껏껑께껴꼬꼭꼴꼼꼽꽂꽃꽉꽤꾸꾼꿀꿈뀌끄끈끊끌끓끔끗끝끼낌나낙낚난날낡남납낫낭낮낯낱낳내낸냄냇냉냐냥너넉넌널넓넘넣네넥넷녀녁년념녕노녹논놀놈농높놓놔뇌뇨누눈눕뉘뉴늄느늑는늘늙능늦늬니닉닌닐님닙닝다닥닦단닫달닭닮담답닷당닿대댁댐댓더덕던덜덤덥덧덩덮데델도독돈돌돕동돼되된두둑둘둠둡둥뒤뒷드득든듣들듬듭듯등디딩딪따딱딴딸땀땅때땜떠떡떤떨떻떼또똑뚜뚫뚱뛰뜨뜩뜯뜰뜻띄라락란람랍랑랗래랜램랫략량러럭런럴럼럽럿렁렇레렉렌려력련렬렵령례로록론롬롭롯료루룩룹룻뤄류륙률륭르른름릇릎리릭린림립릿마막만많말맑맘맙맛망맞맡맣매맥맨맵맺머먹먼멀멈멋멍멎메멘멩며면멸명몇모목몬몰몸몹못몽묘무묵묶문묻물뭄뭇뭐뭘뭣므미민믿밀밉밌및밑바박밖반받발밝밟밤밥방밭배백뱀뱃뱉버번벌범법벗베벤벨벼벽변별볍병볕보복볶본볼봄봇봉뵈뵙부북분불붉붐붓붕붙뷰브븐블비빌빔빗빚빛빠빨빵빼뺏뺨뻐뻔뻗뼈뽑뿌뿐쁘쁨사삭산살삶삼삿상새색샌생샤서석섞선설섬섭섯성세섹센셈셋셔션소속손솔솜솟송솥쇄쇠쇼수숙순술숨숫숲쉬쉽슈스슨슬슴습슷승시식신싣실싫심십싯싱싶싸싹싼쌀쌍쌓써썩썰썹쎄쏘쏟쑤쓰쓴쓸씀씌씨씩씬씹씻아악안앉않알앓암압앗앙앞애액앨야약얀얄얇양얗얘어억언얹얻얼엄업없엇엉엌엎에엔엘여역연열엷염엽엿영옆예옛오옥온올옮옳옷와완왕왜왠외왼요욕용우욱운울움웃웅워원월웨웬위윗유육율으윽은을음응의이익인일읽잃임입잇있잊잎자작잔잖잘잠잡장잦재쟁저적전절젊점접젓정젖제젠젯져조족존졸좀좁종좋좌죄주죽준줄줌줍중쥐즈즉즌즐즘증지직진질짐집짓징짙짚짜짝짧째쨌쩌쩍쩐쪼쪽쫓쭈쭉찌찍찢차착찬찮찰참창찾채책챔챙처척천철첫청체쳐초촉촌총촬최추축춘출춤춥춧충취츠측츰층치칙친칠침칭카칸칼캄캐캠커컨컬컴컵컷켓켜코콜콤콩쾌쿠퀴크큰클큼키킬타탁탄탈탑탓탕태택탤터턱털텅테텍텔템토톤톱통퇴투툴툼퉁튀튜트특튼튿틀틈티틱팀팅파팎판팔패팩팬퍼퍽페펴편펼평폐포폭표푸푹풀품풍퓨프플픔피픽필핏핑하학한할함합항해핵핸햄햇행향허헌험헤헬혀현혈협형혜호혹혼홀홍화확환활황회획횟횡효후훈훌훔훨휘휴흉흐흑흔흘흙흡흥흩희흰히힘';

const out = process.argv[2];
if (!out) {
	for (const f of FONTS) {
		const target = path.join(root, `static/fonts/${f.name}.woff2`);
		if (fs.existsSync(target)) console.log(`${f.name}: 그대로`);
		else await make(f, new Set(latin + hangul()), target, false);
	}
} else {
	const dir = path.resolve(root, out), body = new Set(latin + common), title = new Set(latin);
	const add = (set, s) => { for (const ch of s) if (ch > ' ') set.add(ch); };
	for (const f of walk(dir)) if (/\.(html|js|json)$/.test(f)) add(body, fs.readFileSync(f, 'utf8'));
	/* 제목 글꼴이 쓰이는 곳: 제목 줄, 목차 자료, 쪽의 뼈대 */
	for (const f of walk(path.join(root, 'src'))) {
		if (!/\.(svelte|ts)$/.test(f)) continue;
		const s = fs.readFileSync(f, 'utf8');
		if (/[\\/](routes|data[\\/]catalog\.ts|kit[\\/]Sim\.svelte)/.test(f)) add(title, s);
		else for (const m of s.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/g)) add(title, m[1]);
	}
	await Promise.all(FONTS.map((f) => make(f, f.name === 'hahmlet' ? title : body, path.join(dir, `fonts/${f.name}.woff2`), true)));
}
