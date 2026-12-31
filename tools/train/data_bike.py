"""서울 공공자전거 자료를 화면에서 바로 읽는 작은 파일로 줄인다.

    python -I tools/train/data_bike.py <받은 SeoulBikeData.csv> <프로젝트의 src/data>

만드는 파일: bike.ts (하루 365줄, 시간대별 평균), bike-hourly.ts (8주치 시간별), bike-fit.ts (맞춤 결과 기준값)
원본: Seoul Bike Sharing Demand, UCI Machine Learning Repository (2020), doi:10.24432/C5F62R, CC BY 4.0
받은 곳(내용이 같은지 확인함):
  https://raw.githubusercontent.com/tk3369/seoul-bike-sharing-demand/main/SeoulBikeData.csv
  https://raw.githubusercontent.com/mikhail-balandin/Seoul-Bike-Sharing-Demand-Prediction/main/SeoulBikeData.csv
  https://raw.githubusercontent.com/SathishkumarVE/SeoulBikeSharingDemand/master/SeoulBikeDataFinal.csv  (자료를 만든 사람의 저장소. 제목 줄만 다르다)
"""
import csv, datetime as dt, hashlib, json, pathlib, sys
import numpy as np

SHA = '373339b71a8935d69e9af0abf26a70744632119862eeb3919efb389a7b749c60'
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
assert hashlib.sha256(src.read_bytes()).hexdigest() == SHA, '원본이 다르다'
rows = list(csv.reader(src.open(encoding='latin-1')))[1:]
assert len(rows) == 8760

day = [dt.datetime.strptime(r[0], '%d/%m/%Y').date() for r in rows[::24]]
assert [int(r[2]) for r in rows] == list(range(24)) * 365 and all((b - a).days == 1 for a, b in zip(day, day[1:]))
col = lambda k, f=float: np.array([f(r[k]) for r in rows]).reshape(365, 24)
count, temp, hum, rain, snow = col(1, int), col(3), col(4), col(9), col(10)
runs, holiday = col(13, lambda s: s == 'Yes'), col(12, lambda s: s == 'Holiday')[:, 0]
season = [('Spring', 'Summer', 'Autumn', 'Winter').index(r[11]) for r in rows[::24]]
hum = np.where(hum == 0, np.nan, hum)  # 0% 로 적힌 17시간은 빠진 값

num = lambda v, d=1: (f'{round(float(v), d):.{d}f}'.rstrip('0').rstrip('.') if d else str(int(round(float(v))))).replace('-0', '0' if round(float(v), d) == 0 else '-0')


def rowsof(items, per, tab='\t'):
    return '\n'.join(tab + ','.join(items[i:i + per]) + ',' for i in range(0, len(items), per))


hours = runs.sum(1)
T = np.round(temp.mean(1), 1)
Y = count.sum(1)
wd = np.array([d.weekday() for d in day])  # 0 월
full = hours == 24
table = [f'[{num(T[i])},{num(np.nanmean(hum[i]), 0)},{num(rain[i].sum())},{num(snow[i].max())},{int(holiday[i])},{season[i]},{hours[i]},{Y[i]}]' for i in range(365)]
work, rest = (wd < 5) & ~holiday & full, (wd >= 5) & full
mean = lambda m: ','.join(str(int(round(v))) for v in count[m].mean(0))

(out / 'bike.ts').write_text(f'''/*
  서울시 공공자전거를 하루에 몇 번 빌렸을까. 2017-12-01부터 2018-11-30까지 365일의 대여 수와 날씨.
  Seoul Bike Sharing Demand (UCI Machine Learning Repository 2020, doi:10.24432/C5F62R), CC BY 4.0. 시간별 8,760줄을 하루씩 묶었다.
  https://archive.ics.uci.edu/dataset/560/seoul+bike+sharing+demand
  tools/train/data_bike.py 가 만든 파일이다. 손으로 고치지 않는다.

  원자료에서 알아 둘 것
  - 자전거를 빌려주지 않은 날이 12일 있고(대여 수 0), 2018-10-06은 아침 7시부터 빌려주었다. 기온과 대여 수의 관계를 볼 때는 BIKE_OPEN(종일 빌려준 352일)을 쓴다.
  - 습도가 0%로 적힌 17시간은 빠진 값으로 보고 평균에서 뺐다.
  - 휴일은 원자료에 적힌 그대로다. 12월 22·24·31일이 휴일로 적혀 있고, 어린이날(5/5)과 대체 휴일(5/7, 9/26), 지방선거일(6/13)은 빠져 있다.
*/
export const BIKE_SOURCE = '서울시 공공자전거 대여 기록 2017.12–2018.11 (UCI 자료 저장소, CC BY 4.0)';
export const SEASONS = ['봄', '여름', '가을', '겨울'] as const;
/** 0 일요일 … 6 토요일. Date 의 getDay() 와 같은 차례 */
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

export interface BikeDay {{
	/** 2017-12-01을 0으로 센 날 번호 (0…364) */
	i: number;
	/** '2017-12-01' */
	date: string;
	/** 요일. 0 일 … 6 토 */
	dow: number;
	/** 하루 평균 기온 ℃ */
	temp: number;
	/** 하루 평균 습도 % */
	humidity: number;
	/** 하루 동안 내린 비 mm */
	rain: number;
	/** 그날 눈이 가장 깊이 쌓였을 때 cm */
	snow: number;
	holiday: boolean;
	/** 0 봄(3–5월), 1 여름, 2 가을, 3 겨울 */
	season: 0 | 1 | 2 | 3;
	/** 하루 동안 빌린 횟수 */
	count: number;
	/** 하루 종일(24시간) 빌려준 날인가 */
	open: boolean;
}}

/* [평균 기온, 습도, 비, 눈, 휴일, 계절, 빌려준 시간, 빌린 횟수] */
const ROWS: readonly (readonly [number, number, number, number, 0 | 1, 0 | 1 | 2 | 3, number, number])[] = [
{rowsof(table, 6)}
];
const START = Date.UTC(2017, 11, 1), DAY = 86400000;
export const BIKE_DAYS: readonly BikeDay[] = ROWS.map(([temp, humidity, rain, snow, h, season, hours, count], i) => {{
	const d = new Date(START + i * DAY);
	return {{ i, date: d.toISOString().slice(0, 10), dow: d.getUTCDay(), temp, humidity, rain, snow, holiday: h === 1, season, count, open: hours === 24 }};
}});
/** 종일 빌려준 352일 */
export const BIKE_OPEN: readonly BikeDay[] = BIKE_DAYS.filter((d) => d.open);

/** 0시부터 23시까지, 한 시간에 빌린 횟수의 평균. 평일은 휴일을 뺀 월–금 {work.sum()}일, 주말은 토·일 {rest.sum()}일 (종일 빌려준 날만) */
export const BIKE_BY_HOUR = {{
	weekday: [{mean(work)}],
	weekend: [{mean(rest)}]
}} as const;
''')

# ---------- 8주치 시간별: 월요일에 시작하고 날마다 종일 빌려준 구간 가운데 '요일×시각' 평균이 가장 잘 들어맞는 곳 ----------
best = None
for s in range(365 - 55):
    if wd[s] or not full[s:s + 56].all():
        continue
    y = count[s:s + 56].astype(float)
    fit = np.tile(y.reshape(8, 7, 24).mean(0), (8, 1, 1)).reshape(56, 24)
    r2 = 1 - ((y - fit) ** 2).sum() / ((y - y.mean()) ** 2).sum()
    if best is None or r2 > best[0]:
        best = (r2, s)
r2, s = best
w = slice(s, s + 56)
(out / 'bike-hourly.ts').write_text(f'''/*
  서울시 공공자전거를 한 시간마다 몇 번 빌렸을까. {day[s]}(월)부터 {day[s + 55]}(일)까지 8주, 1,344시간.
  Seoul Bike Sharing Demand (UCI Machine Learning Repository 2020, doi:10.24432/C5F62R), CC BY 4.0. https://archive.ics.uci.edu/dataset/560/seoul+bike+sharing+demand
  tools/train/data_bike.py 가 만든 파일이다. 손으로 고치지 않는다.
  월요일에 시작해 8주 동안 하루도 쉬지 않은 구간 가운데, 요일과 시각의 평균 무늬가 가장 뚜렷한 곳을 골랐다(무늬가 설명하는 몫 R² {r2:.3f}).
*/
export const BIKE_HOURLY_SOURCE = '서울시 공공자전거 시간별 대여 기록 2018.7.2–8.26 (UCI 자료 저장소, CC BY 4.0)';
/** 첫 시간. 2018년 7월 2일 월요일 0시 */
export const BIKE_HOURLY_START = '{day[s]}';
/** 한 시간 동안 빌린 횟수. i번째는 {day[s]} 0시에서 i시간 뒤. 하루는 24칸, 한 주는 168칸 */
export const BIKE_HOURLY: readonly number[] = [
{rowsof([str(v) for v in count[w].reshape(-1)], 24)}
];
/** 같은 차례의 기온 ℃ */
export const BIKE_HOURLY_TEMP: readonly number[] = [
{rowsof([num(v) for v in temp[w].reshape(-1)], 24)}
];
/** 같은 차례의 비 mm */
export const BIKE_HOURLY_RAIN: readonly number[] = [
{rowsof([num(v) for v in rain[w].reshape(-1)], 24)}
];
''')

# ---------- 맞춤 기준값 ----------
open_ = np.where(full)[0]
few = open_[::28]
Z = lambda x: (np.asarray(x, float) - 10) / 25
van = lambda x, d: np.vander(Z(x), d + 1, increasing=True)
rmse = lambda a, b: float(np.sqrt(((a - b) ** 2).mean()))
GRID = [-14, -10, -5, 0, 5, 10, 15, 20, 25, 30, 33]


def polys(tr, te=None):
    res = []
    for d in (1, 2, 9):
        c, *_ = np.linalg.lstsq(van(T[tr], d), Y[tr].astype(float), rcond=None)
        p = van(T[tr], d) @ c
        r = {'degree': d, 'w': [round(float(v), 4) for v in c], 'rmse': round(rmse(p, Y[tr]), 2), 'r2': round(float(1 - ((p - Y[tr]) ** 2).sum() / ((Y[tr] - Y[tr].mean()) ** 2).sum()), 6)}
        if te is not None:
            r['test'] = round(rmse(van(T[te], d) @ c, Y[te]), 2)
        r['at'] = [round(float(v), 2) for v in van(GRID, d) @ c]
        res.append(r)
    return res


def poisson(tr):
    """로그 연결 포아송 회귀 (뉴턴법)"""
    A, y = van(T[tr], 1), Y[tr].astype(float)
    b = np.array([np.log(y.mean()), 0.])
    for _ in range(60):
        m = np.exp(A @ b)
        b = b + np.linalg.solve(A.T * m @ A, A.T @ (y - m))
    m = np.exp(A @ b)
    return {'w': [round(float(v), 8) for v in b], 'rmse': round(rmse(m, y), 2), 'at': [round(float(v), 2) for v in np.exp(van(GRID, 1) @ b)]}


rest_ = np.setdiff1d(open_, few)
data = {'all': {'n': len(open_), 'fits': polys(open_), 'poisson': poisson(open_)}, 'few': {'days': [int(i) for i in few], 'fits': polys(few, rest_)}}
js = lambda v: json.dumps(v, ensure_ascii=False).replace('"', '').replace(',', ', ').replace('  ', ' ')
fitline = lambda f: '\t\t{ ' + ', '.join(f'{k}: {js(v)}' for k, v in f.items()) + ' }'
(out / 'bike-fit.ts').write_text(f'''/*
  기온으로 하루 대여 수를 맞힌 결과. 화면에서 계산한 값이 맞는지 견주어 보는 기준값이다 (파이썬 numpy 최소제곱, 64비트).
  자료: bike.ts 의 BIKE_DAYS (Seoul Bike Sharing Demand, UCI, CC BY 4.0). tools/train/data_bike.py 가 만든 파일이다. 손으로 고치지 않는다.
  기온 t 는 z = (t − 10) / 25 로 바꾸어 넣는다(−1…1 사이). 예측 = w[0] + w[1]·z + w[2]·z² + …
*/
export const FIT_SOURCE = '서울시 공공자전거 대여 기록을 맞춘 계산 (자료: UCI 자료 저장소, CC BY 4.0)';
export const toZ = (temp: number) => (temp - 10) / 25;
/** 기준값 at 을 잰 기온들 ℃ */
export const FIT_AT: readonly number[] = [{', '.join(map(str, GRID))}];
export interface PolyFit {{
	degree: number;
	/** z 의 0차, 1차, 2차 … 계수 */
	w: readonly number[];
	/** 맞추는 데 쓴 날들에서 어긋난 정도 (제곱 평균의 제곱근, 회) */
	rmse: number;
	r2: number;
	/** 쓰지 않은 나머지 날들에서 어긋난 정도 (few 에만 있다) */
	test?: number;
	/** FIT_AT 기온마다의 예측 */
	at: readonly number[];
}}
/** 종일 빌려준 352일을 모두 써서 맞춘 것 */
export const FIT_ALL: {{ n: number; fits: readonly PolyFit[]; poisson: {{ w: readonly number[]; rmse: number; at: readonly number[] }} }} = {{
	n: {data['all']['n']},
	fits: [
{(','+chr(10)).join(fitline(f) for f in data['all']['fits'])}
	],
	/** 포아송 회귀: 예측 = exp(w[0] + w[1]·z). 추운 날에도 0 아래로 내려가지 않는다 */
	poisson: {fitline(data['all']['poisson']).strip()}
}};
/** 운영일을 넉 주(28일)에 하루씩만 뽑은 {len(few)}일로 맞춘 것. days 는 BIKE_DAYS 의 번호. 나머지 {len(rest_)}일에서 잰 어긋남이 test 이다 */
export const FIT_FEW: {{ days: readonly number[]; fits: readonly PolyFit[] }} = {{
	days: {js(data['few']['days'])},
	fits: [
{(','+chr(10)).join(fitline(f) for f in data['few']['fits'])}
	]
}};
''')

print(json.dumps({'합계': int(Y.sum()), '운영일': int(full.sum()), '평균(운영일)': round(float(Y[full].mean()), 3), '최소/최대(운영일)': [int(Y[full].min()), int(Y[full].max())], '평균 기온': round(float(T.mean()), 4), '상관(운영일)': round(float(np.corrcoef(T[full], Y[full])[0, 1]), 5), '비 합': round(float(rain.sum()), 1), '휴일': int(holiday.sum()), '평일/주말 일수': [int(work.sum()), int(rest.sum())], '8주': [str(day[s]), round(r2, 4), int(count[w].sum())], '전체 맞춤': [(f['degree'], f['rmse'], f['r2']) for f in data['all']['fits']], '포아송': data['all']['poisson']['rmse'], '13일': [(f['degree'], f['rmse'], f['test']) for f in data['few']['fits']]}, ensure_ascii=False, indent=1))
for f in ('bike.ts', 'bike-hourly.ts', 'bike-fit.ts'):
    print(f, (out / f).stat().st_size)
