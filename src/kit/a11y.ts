/* 그림(svg)은 화면 낭독기가 설명 한 줄로 읽는다. 그 안에 끌거나 누를 것이 있으면 안으로 들어갈 수 있게 ‘묶음’으로 바꾼다.
   누를 수 있는 <g> 에 {@attach openSvg} 로 붙인다. */
export const openSvg = (el: Element) => {
	const svg = (el as SVGElement).ownerSVGElement;
	if (svg?.getAttribute('role') === 'img') svg.setAttribute('role', 'group');
};
