/*
  어느 대학 가라테 동아리 회원 34명과, 동아리 밖에서도 어울린 사이를 이은 줄 78개. 1970년대에 사범과 회장이 다투다 동아리가 둘로 갈라졌다.
  Zachary (1977), Journal of Anthropological Research 33. 자료는 networkx 3.7 에 든 것 (BSD 3-Clause, © NetworkX Developers)
  https://networkx.org/documentation/stable/reference/generated/networkx.generators.social.karate_club_graph.html
  tools/train/data_karate.py 가 만든 파일이다. 손으로 고치지 않는다.
  번호는 0부터 센다(논문은 1부터). 사범은 0번, 회장은 33번이다. side 는 갈라진 뒤에 실제로 들어간 동아리다.
  8번(논문의 9번)은 회장 쪽 사람이었는데도 갈라질 때 사범 편으로 갔다. 줄만 보고 편을 맞히는 방법들이 자주 틀리는 자리다.
*/
export const KARATE_SOURCE = '재커리의 가라테 동아리 (Zachary 1977, networkx 자료, BSD 3-Clause)';
export const KARATE_SIDES = ['사범 편', '회장 편'] as const;
export const INSTRUCTOR = 0, PRESIDENT = 33;

export interface Member {
	/** 0…33 */
	id: number;
	/** 갈라진 뒤 들어간 곳. 0 사범 편(17명), 1 회장 편(17명) */
	side: 0 | 1;
	/** 화면 자리. x 는 −1…1, y 는 −0.7…0.7 (위가 양수). 서로 0.170 이상 떨어져 있다 */
	x: number; y: number;
}
/* [편, x, y]. 힘 기반 배치에서 출발해 겹침과 선 교차를 줄인 고정 자리 (교차 34곳) */
const ROWS: readonly (readonly [0 | 1, number, number])[] = [
	[0,-.423,-.316],[0,-.334,.312],[0,-.03,-.05],[0,-.183,.045],[0,-.791,-.302],[0,-.457,-.698],[0,-.706,-.547],[0,-.23,-.121],[0,-.143,.402],[1,.251,-.117],
	[0,-.529,-.524],[0,-.85,-.059],[0,-.13,-.258],[0,-.155,.218],[1,.559,.371],[1,.388,.298],[0,-.995,-.697],[0,-.759,.216],[1,.712,.298],[0,-.395,.471],
	[1,.562,.139],[0,-.625,.107],[1,.35,.502],[1,.992,-.219],[1,.419,-.7],[1,.738,-.618],[1,.854,-.086],[1,.315,-.44],[1,.371,-.248],[1,.823,.088],
	[1,.061,.644],[1,.568,-.3],[1,.676,.665],[1,.317,.077],
];
export const KARATE: readonly Member[] = ROWS.map(([side, x, y], id) => ({ id, side, x, y }));
/** 줄 78개. [작은 번호, 큰 번호] */
export const KARATE_EDGES: readonly (readonly [a: number, b: number])[] = [
	[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[0,7],[0,8],[0,10],[0,11],[0,12],[0,13],[0,17],[0,19],[0,21],[0,31],
	[1,2],[1,3],[1,7],[1,13],[1,17],[1,19],[1,21],[1,30],[2,3],[2,7],[2,8],[2,9],[2,13],[2,27],[2,28],[2,32],
	[3,7],[3,12],[3,13],[4,6],[4,10],[5,6],[5,10],[5,16],[6,16],[8,30],[8,32],[8,33],[9,33],[13,33],[14,32],[14,33],
	[15,32],[15,33],[18,32],[18,33],[19,33],[20,32],[20,33],[22,32],[22,33],[23,25],[23,27],[23,29],[23,32],[23,33],[24,25],[24,27],
	[24,31],[25,31],[26,29],[26,33],[27,33],[28,31],[28,33],[29,32],[29,33],[30,32],[30,33],[31,32],[31,33],[32,33],
];
/** 같은 차례의 78개. 둘이 동아리 밖에서 함께한 자리가 몇 가지인가 (1–7) */
export const KARATE_WEIGHTS: readonly number[] = [
	4,5,3,3,3,3,2,2,2,3,1,3,2,2,2,2,6,3,4,5,1,2,2,2,3,4,5,1,3,2,2,2,3,3,3,2,3,5,3,
	3,3,3,3,4,2,3,3,2,3,4,1,2,1,3,1,2,3,5,4,3,5,4,2,3,2,7,4,2,4,2,2,4,2,3,3,4,4,5,
];
/** 저마다 줄로 이어진 사람들 */
export const KARATE_NEIGHBORS: readonly (readonly number[])[] = KARATE.map(({ id }) => KARATE_EDGES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])));

/** 계산이 맞는지 견주어 보는 기준값 (networkx 3.7, 줄의 무게는 쓰지 않음) */
export const KARATE_CHECK = {
	/** 실제로 갈라진 두 편의 모듈성 */
	realQ: 0.358235,
	/** 루뱅을 200번 돌려 얻은 가장 높은 모듈성과 그때의 묶음 (4개) */
	bestQ: 0.419790,
	bestGroups: '0000111022100022102020233323322322',
	/** 페이지랭크 (따라갈 확률 0.85, 모두 더하면 1) */
	pagerank: [.096997,.052877,.057079,.035860,.021978,.029111,.029111,.024490,.029766,.014309,.021978,.009565,.014645,.029536,.014536,.014536,.016784,.014559,.014536,.019605,.014536,.014559,.014536,.031523,.021076,.021006,.015044,.025640,.019573,.026289,.024590,.037158,.071693,.100919]
} as const;

/** 자료를 다시 나눠 줄 때 함께 실어야 하는 글. 빌드하면 주석이 사라지므로 출처 화면에서 이 값을 보여 준다 (원문에서 메일 주소만 뺐다) */
export const KARATE_LICENSE = `Copyright (c) 2004-2026, NetworkX Developers
Aric Hagberg
Dan Schult
Pieter Swart
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

* Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following
disclaimer in the documentation and/or other materials provided
with the distribution.

* Neither the name of the NetworkX Developers nor the names of its
contributors may be used to endorse or promote products derived
from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
