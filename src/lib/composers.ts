// 音乐史地图数据：人物与作品信息均依据公开史实整理
// x/y 是底图上的百分比坐标；longitude/latitude 是城市级代表点。
// 地点性质与依据分别见 locationKind 和 sources。

import { chinaMapPoint } from './china-map'
import almanac from './western-musician-almanac.json'
import portraitRecords from './western-portraits.json'
import birthplaceRecords from './western-birthplaces.json'

export const ALMANAC_TITLE = '西方音乐家年表（增订校勘版）'
type AlmanacEntry = (typeof almanac)[number]
interface Portrait { image: string; source: string; credit: string; license: string; licenseUrl?: string; note?: string }
interface Birthplace { longitude: number; latitude: number; label: string; source: string; sourceTitle?: string; coordinateSource: string }
const westernPortraits: Record<string, Portrait | undefined> = portraitRecords
const westernBirthplaces: Record<string, Birthplace | undefined> = birthplaceRecords

function chinaLocation(longitude: number, latitude: number) {
  return { longitude, latitude, ...chinaMapPoint(longitude, latitude) }
}

export interface Composer {
  id: string
  name: string
  years: string
  era: string
  region: string
  x?: number
  y?: number
  almanac?: AlmanacEntry
  portrait?: Portrait
  avatar: string
  intro: string
  works: string
  note: string // 思政/中外对照注解
  sources: HistorySource[]
  locationLabel?: string
  locationKind?: 'birthplace' | 'associated'
  longitude?: number
  latitude?: number
  birthRegion?: 'china' | 'europe' | 'north-america'
}

export interface HistorySource { title: string; url: string; supportsLocation?: boolean }
export interface Era {
  id: string
  label: string
  span: string
  almanacPeriod?: string
  chinaContext?: string
  sources?: HistorySource[]
}

const KUNQU_SOURCE = { title: '中国非遗网 · 昆曲国家级项目档案', url: 'https://www.ihchina.cn/ccr_detail/13133/' }
const JINGJU_SOURCE = { title: '中国非遗网 · 京剧国家级项目档案', url: 'https://www.ihchina.cn/art/detail/id/13202.html' }
const LIU_SOURCE = { title: '中央音乐学院 · 刘天华创作与国乐改进', url: 'https://www.ccom.edu.cn/info/2621/28121.htm' }
const NIE_SOURCE = { title: '中国国家博物馆 ·《电通画报》与国歌创作', url: 'https://www.chnmuseum.cn/zp/zpml/gmww/202008/t20200824_247207.shtml' }
const SCHOOL_SONG_SOURCE = { title: '中央音乐学院 · 民国音乐课本与学堂乐歌', url: 'https://zhuanti.ccom.edu.cn/2015qy/info/1002/1003.htm' }

export const CHINA_ERAS: Era[] = [
  { id: 'ancient', label: '先秦至汉唐', span: '约前11世纪 — 907年' },
  { id: 'songyuan', label: '宋元', span: '960 — 1368年' },
  { id: 'mingqing', label: '明清', span: '1368 — 1912年' },
  { id: 'modern', label: '近现代', span: '1912 — 1949年' },
]

export const EUROPE_ERAS: Era[] = [
  { id: 'renaissance', almanacPeriod: '文艺复兴', label: '文艺复兴', span: '约1400 — 1600年' },
  { id: 'baroque', almanacPeriod: '巴洛克', label: '巴洛克时期', span: '1600 — 1750年', chinaContext: '同期中国处于明末至清前期。昆曲在明代发展成型，天启至康熙年间蓬勃兴盛，可对照欧洲巴洛克音乐，观察不同社会中的戏剧与音乐表达。', sources: [KUNQU_SOURCE] },
  { id: 'classical', almanacPeriod: '古典主义', label: '古典主义时期', span: '1750 — 1820年', chinaContext: '同期中国处于清代乾隆至道光年间。1790年起徽班陆续进京，并吸收昆曲、秦腔及地方音乐，逐步孕育京剧，可对照欧洲古典时期的舞台音乐。', sources: [JINGJU_SOURCE] },
  { id: 'romantic', almanacPeriod: '浪漫主义', label: '浪漫主义时期', span: '1820 — 1900年', chinaContext: '同期中国的京剧在多种地方声腔交流融合中发展，以西皮、二黄为主要声腔。可对照欧洲浪漫主义的民族风格，理解地域音乐如何形成新的表达。', sources: [JINGJU_SOURCE] },
  { id: 'impressionist', almanacPeriod: '印象派', label: '印象派', span: '约1890 — 1920年' },
  { id: 'modern20', almanacPeriod: '20世纪现代', label: '20世纪近现代', span: '1900 — 2000年', chinaContext: '20世纪前期，中国学校音乐教育与学堂乐歌发展；刘天华探索国乐改进，聂耳等参与救亡音乐创作。可从教育、民族音乐传承和时代选择三个角度开展对照。', sources: [SCHOOL_SONG_SOURCE, LIU_SOURCE, NIE_SOURCE] },
]

export const CHINA_COMPOSERS: Composer[] = [
  {
    id: 'boji',
    name: '伯牙（传说）',
    years: '春秋时期',
    era: 'ancient',
    region: '湖北武汉一带（传说核心流布地）',
    locationLabel: '武汉汉阳（传说关联地）', locationKind: 'associated', ...chinaLocation(114.266, 30.55), birthRegion: 'china',
    avatar: '/avatars/boji.png',
    intro: '春秋时期琴师，「高山流水遇知音」典故的主人公，本应用「知音」之名即源于此。',
    works: '相关琴曲与典故：《高山》《流水》。典故与后世传谱不能直接等同于可考证的个人作曲记录。',
    note: '学习提示：从伯牙与子期的故事理解倾听、友谊与相互理解；人物事迹须区分民间传说与可考史实。',
    sources: [{ title: '湖北省人民政府 · 伯牙、子期传说与汉阳关联', url: 'https://www.fohb.gov.cn/info/2022-09/20220925130500_796.html', supportsLocation: true }, { title: '故宫博物院 · 高山流水图与典故', url: 'https://www.dpm.org.cn/collection/paint/232545.html' }],
  },
  {
    id: 'jikang',
    name: '嵇康',
    years: '224 — 263年',
    era: 'ancient',
    region: '谯国铚县（今安徽濉溪）',
    locationLabel: '安徽濉溪（古谯国铚县）', locationKind: 'birthplace', ...chinaLocation(116.7662, 33.915), birthRegion: 'china',
    avatar: '/avatars/jikang.png',
    intro: '魏晋时期思想家、音乐家，「竹林七贤」之一，临刑前弹奏《广陵散》，叹「《广陵散》于今绝矣」。',
    works: '善弹《广陵散》，著《琴赋》《声无哀乐论》，是中国音乐美学史上的重要文献。',
    note: '《声无哀乐论》讨论音乐与情感的关系。学习时可比较不同听者对同一段琴声的感受，并尊重各自的理解。',
    sources: [{ title: '濉溪县人民政府 · 濉溪历史与嵇康故里', url: 'https://www.sxx.gov.cn/mhsx/sxgk/sxjj/index.html', supportsLocation: true }, { title: '故宫博物院 ·《广陵散》词条', url: 'https://www.dpm.org.cn/lemmas/242695.html' }, { title: '中国非遗网 · 田青谈古琴的人文精神', url: 'https://www.ihchina.cn/Article/Index/detail?id=19103' }],
  },
  {
    id: 'jiangkui',
    name: '姜夔',
    years: '约1155 — 1221年',
    era: 'songyuan',
    region: '鄱阳（今江西鄱阳），长期游历江浙',
    locationLabel: '江西鄱阳', locationKind: 'birthplace', ...chinaLocation(116.7036, 29.005), birthRegion: 'china',
    avatar: '/avatars/jiangkui.png',
    intro: '南宋词人、音乐家，自度曲（自作词曲）传世，是宋代词乐最重要的留存者。',
    works: '《白石道人歌曲》存词曲十七首，附宋俗字谱，含《扬州慢》《杏花天影》等名篇。',
    note: '《扬州慢》写于金兵南侵后的扬州，「废池乔木，犹厌言兵」，寄托深重的家国之痛。',
    sources: [{ title: '文化和旅游部 · 姜夔为江西鄱阳人', url: 'https://www.mct.gov.cn/preview/special/3578/3589/201204/t20120411_236823.html', supportsLocation: true }, { title: '中国音乐学院《中国音乐》· 姜夔词乐传承研究', url: 'https://cmj.ccmusic.edu.cn/zh/article/doi/10.13812/j.cnki.cn11-1379/j.2026.02.005/' }, { title: '中央音乐学院 ·《扬州慢》的历史与音乐阐释', url: 'https://zhuanti.ccom.edu.cn/2022zgctyyxh/info/1002/1351.htm' }],
  },
  {
    id: 'zhu-zaiyu', name: '朱载堉', years: '1536 — 1611年', era: 'mingqing',
    region: '河南沁阳', avatar: '',
    locationLabel: '河南沁阳（古怀庆府河内县）', locationKind: 'birthplace', ...chinaLocation(112.9507, 35.087), birthRegion: 'china',
    intro: '明代乐律学家。通过数学计算与乐律实验探索十二平均律，体现了中国传统乐学与科学研究的联系。',
    works: '乐律著述《乐律全书》。此处收录其音乐理论贡献，不将乐律著作当作钢琴演奏曲目。',
    note: '学习提示：从传统乐律的科学探索理解文化传承与创新；把音乐听觉经验与可验证的测量、计算联系起来。',
    sources: [{ title: '焦作市纪委监委 · 朱载堉为怀庆府河内县人', url: 'https://www.jzjjw.gov.cn/sitesources/jzjjw/page_pc/xcjy/dssj/article77938ff4c3de4e019d8d0fdcfa0a3059.html', supportsLocation: true }, { title: '河南博物院 · 明代宗室艺术与朱载堉乐律贡献', url: 'https://www.chnmus.net/sitesources/hnsbwy/page_pc/dzjp/mzyp/xlwzcfcstlbsbt/list1.html' }, { title: '国家图书馆 · 国家珍贵古籍名录《乐律全书》', url: 'https://www.nlc.cn/migrated/pcab.nlc.cn/gjml/gjzggj/201412/U020141217513656781431.pdf' }],
  },
  {
    id: 'huayanjun',
    name: '华彦钧（阿炳）',
    years: '1893 — 1950年',
    era: 'modern',
    region: '江苏无锡',
    locationLabel: '江苏无锡雷尊殿旁', locationKind: 'birthplace', ...chinaLocation(120.3119, 31.4912), birthRegion: 'china',
    avatar: '/avatars/huayanjun.png',
    intro: '民间音乐家，道士出身，晚年失明后沿街卖艺，1950年中央音乐学院为其抢录了仅存的几首乐曲。',
    works: '二胡曲《二泉映月》《听松》《寒春风曲》，琵琶曲《大浪淘沙》《昭君出塞》《龙船》。',
    note: '《二泉映月》出自民间艺人之手，是中国民族音乐遗产抢救性保护的标志性事件。',
    sources: [{ title: '文化和旅游部 · 阿炳出生于无锡雷尊殿旁', url: 'https://www.mct.gov.cn/wlbphone/wlbydd/xxfb/qglb/js/202108/t20210819_927232.html', supportsLocation: true }, { title: '中国艺术研究院 · 阿炳六首传世乐曲与1950年录音', url: 'https://lib.zgysyjy.org.cn/ting_detail/598530.html' }],
  },
  {
    id: 'liutianhua',
    name: '刘天华',
    years: '1895 — 1932年',
    era: 'modern',
    region: '江苏江阴，任教于北平',
    locationLabel: '江苏江阴西横街', locationKind: 'birthplace', ...chinaLocation(120.275, 31.91), birthRegion: 'china',
    avatar: '/avatars/liutianhua.png',
    intro: '近代民族音乐家，将二胡从民间伴奏乐器提升为独奏乐器并引入高等音乐教育。',
    works: '二胡曲《光明行》《空山鸟语》《良宵》等十首，及四十七首练习曲。',
    note: '在「全盘西化」的争论声中，他选择整理国乐遗产、改进民族乐器，走中西融合之路。',
    sources: [{ title: '江阴市人民政府 · 刘天华生于江阴西横街', url: 'https://www.jiangyin.gov.cn/doc/2018/08/29/956064.shtml', supportsLocation: true }, LIU_SOURCE],
  },
  {
    id: 'xianxinghai',
    name: '冼星海',
    years: '1905 — 1945年',
    era: 'modern',
    region: '出生于澳门，祖籍广东番禺，后赴延安',
    locationLabel: '澳门', locationKind: 'birthplace', ...chinaLocation(113.5439, 22.1987), birthRegion: 'china',
    avatar: '/avatars/xianxinghai.png',
    intro: '人民音乐家。巴黎求学归国后投身抗日救亡歌咏运动，1938年赴延安任鲁迅艺术学院音乐系主任。',
    works: '《黄河大合唱》《生产大合唱》，歌曲《在太行山上》《到敌人后方去》等。',
    note: '《黄河大合唱》诞生于民族危亡之际，以黄河为象征凝聚全民族抗战意志，是音乐与时代同频共振的典范。',
    sources: [{ title: '文化和旅游部 · 冼星海出生于澳门', url: 'https://www.mct.gov.cn/whzx/whyw/201112/t20111201_707477.htm', supportsLocation: true }, { title: '中央音乐学院 ·《黄河大合唱》创作与时代背景', url: 'https://zhuanti.ccom.edu.cn/dangjian/info/1011/4121.htm' }],
  },
  {
    id: 'nieer',
    name: '聂耳',
    years: '1912 — 1935年',
    era: 'modern',
    region: '云南昆明，活跃于上海',
    locationLabel: '云南昆明甬道街', locationKind: 'birthplace', ...chinaLocation(102.8329, 24.8801), birthRegion: 'china',
    avatar: '/avatars/nieer.png',
    intro: '中华人民共和国国歌作曲者。短暂一生中创作了大量反映民众疾苦与救亡呼声的歌曲。',
    works: '《义勇军进行曲》《卖报歌》《毕业歌》《大路歌》，民族器乐曲《金蛇狂舞》《翠湖春晓》（改编整理）。',
    note: '《义勇军进行曲》在民族危亡时刻发出「起来」的呐喊，1949年被确定为代国歌，后正式成为国歌。',
    sources: [{ title: '云南党史网 · 聂耳出生于昆明甬道街', url: 'https://www.ynds.yn.gov.cn/html/jinianhuodong/2020/8/18/2f5fa5ce-4972-4ee6-8a7d-dd13432969ea.html', supportsLocation: true }, NIE_SOURCE, { title: '中国国家博物馆 · 聂耳生平与代表作', url: 'https://www.chnmuseum.cn/zl/zlhg/201812/t20181220_32442.shtml' }],
  },
  {
    id: 'heluting', name: '贺绿汀', years: '1903 — 1999年', era: 'modern', avatar: '',
    region: '湖南邵东', locationLabel: '湖南邵东', locationKind: 'birthplace', ...chinaLocation(111.744, 27.258), birthRegion: 'china',
    intro: '作曲家、音乐教育家，曾任上海音乐学院院长。', works: '钢琴曲《牧童短笛》《摇篮曲》，歌曲《游击队歌》。',
    note: '聆听《牧童短笛》开头两条旋律怎样交替出现，可与钢琴课中的复调练习对照。',
    sources: [{ title: '湖南省人民政府 · 贺绿汀出生地与历史录音', url: 'https://www.hunan.gov.cn/hnszf/hnyw/szdt/202307/t20230718_29403586.html', supportsLocation: true }],
  }, {
    id: 'huangzi', name: '黄自', years: '1904 — 1938年', era: 'modern', avatar: '',
    region: '上海浦东川沙', locationLabel: '上海川沙', locationKind: 'birthplace', ...chinaLocation(121.698, 31.192), birthRegion: 'china',
    intro: '作曲家、音乐教育家，在国立音专教授理论作曲。', works: '管弦乐《怀旧》、歌曲《玫瑰三愿》《西风的话》。',
    note: '在艺术歌曲中，可对照演唱旋律与钢琴伴奏如何共同表达歌词。',
    sources: [{ title: '上海音乐学院 · 黄自诞辰120周年', url: 'https://www.shcmusic.edu.cn/2024/0326/c2781a50571/page.htm', supportsLocation: true }],
  }, {
    id: 'dingshande', name: '丁善德', years: '1911 — 1995年', era: 'modern', avatar: '',
    region: '江苏昆山', locationLabel: '江苏昆山', locationKind: 'birthplace', ...chinaLocation(120.982, 31.385), birthRegion: 'china',
    intro: '作曲家、钢琴家、音乐教育家。', works: '《长征交响曲》《新疆舞曲》。',
    note: '可从《新疆舞曲》的重音与节奏着手，体会钢琴怎样表现舞蹈的律动。',
    sources: [{ title: '昆山市人民政府 · 纪念丁善德诞辰110周年', url: 'https://www.ks.gov.cn/kss/lvzx/202112/75367d80977144d49d61a69dc86f4eda.shtml', supportsLocation: true }],
  }, {
    id: 'zhenglvcheng', name: '郑律成', years: '1914 — 1976年', era: 'modern', avatar: '',
    region: '出生地：今韩国光州', locationLabel: '吉林延吉（歌舞剧《郑律成》首演地）', locationKind: 'associated', ...chinaLocation(129.51, 42.89),
    intro: '郑律成出生于今韩国光州，原名郑富恩，曾在延安从事音乐创作，1950年加入中国国籍。',
    works: '《延安颂》《八路军进行曲》（后定为《中国人民解放军军歌》）。',
    note: '2021年，延边大学创作的民族歌舞剧《郑律成》在吉林延吉首演。中国地图标注这处纪念演出地点。',
    sources: [{ title: '外交部 · 中国音乐家郑律成的光州岁月', url: 'https://www.fmprc.gov.cn/web/zwbd_673032/ywfc_673029/202210/t20221019_10785764.shtml' },
      { title: '人民网 · 民族歌舞剧《郑律成》在延吉首演', url: 'https://jl.people.com.cn/n2/2021/0430/c349771-34705482.html', supportsLocation: true }],
  },
]

const westernProfiles: Composer[] = [
  {
    id: 'bach',
    name: '巴赫',
    years: '1685 — 1750年',
    era: 'baroque',
    region: '德国（艾森纳赫、莱比锡）',
    locationLabel: '德国艾森纳赫', locationKind: 'birthplace', longitude: 10.315, latitude: 50.974, birthRegion: 'europe',
    x: 43.5, y: 59, // 莱比锡
    avatar: '/avatars/bach.png',
    intro: '巴洛克音乐集大成者，复调艺术的高峰，被称为「西方音乐之父」。',
    works: '《平均律钢琴曲集》《哥德堡变奏曲》《勃兰登堡协奏曲》《马太受难曲》。',
    note: '同期中国处于清代前期，昆曲广泛发展。可比较不同传统中的声部组织与舞台音乐，避免把中西音乐时期机械对应。',
    sources: [{ title: '莱比锡巴赫档案馆 · 巴赫生于艾森纳赫', url: 'https://www.bach-leipzig.de/de/neutral/johann-sebastian-bach-%E2%80%93-eine-chronologie', supportsLocation: true }, KUNQU_SOURCE],
  },
  {
    id: 'mozart',
    name: '莫扎特',
    years: '1756 — 1791年',
    era: 'classical',
    region: '奥地利（萨尔茨堡、维也纳）',
    locationLabel: '奥地利萨尔茨堡', locationKind: 'birthplace', longitude: 13.0433, latitude: 47.8005, birthRegion: 'europe',
    x: 44, y: 69, // 萨尔茨堡
    avatar: '/avatars/mozart.png',
    intro: '古典主义天才作曲家，五岁作曲，一生留下六百余部作品，涵盖几乎所有体裁。',
    works: '歌剧《费加罗的婚礼》《魔笛》，第四十、四十一交响曲，大量钢琴奏鸣曲与协奏曲。',
    note: '同期中国处于清乾隆年间，1790年徽班进京。可将欧洲歌剧与中国戏曲并置聆听，比较各自的语言、角色与音乐组织。',
    sources: [{ title: '萨尔茨堡莫扎特基金会 · 莫扎特出生地与生平', url: 'https://mozarteum.at/en/mozart-museums/mozarts-birthplace', supportsLocation: true }, { title: '莫扎特基金会 · 数字作品与史料', url: 'https://mozarteum.at/en/digital-mozart-edition' }, JINGJU_SOURCE],
  },
  {
    id: 'beethoven',
    name: '贝多芬',
    years: '1770 — 1827年',
    era: 'classical',
    region: '德国波恩，定居维也纳',
    locationLabel: '德国波恩', locationKind: 'birthplace', longitude: 7.0982, latitude: 50.7374, birthRegion: 'europe',
    x: 39.2, y: 60.5, // 波恩
    avatar: '/avatars/beethoven.png',
    intro: '在失聪中创作的巨人，把古典主义推向顶峰并为浪漫主义开辟道路。',
    works: '九部交响曲，《月光》《热情》《悲怆》奏鸣曲，歌剧《费德里奥》。',
    note: '与清代嘉庆年间同时；此时中国各地民间歌舞、说唱与戏曲声腔（如皮黄腔）蓬勃发展，孕育着京剧的诞生。',
    sources: [{ title: '波恩贝多芬故居 · 贝多芬出生地', url: 'https://www.beethoven.de/en/museum', supportsLocation: true }, { title: '贝多芬故居 · 图像传记及作品史料', url: 'https://internet.beethoven.de/biography/picturebiography.html' }, JINGJU_SOURCE],
  },
  {
    id: 'chopin',
    name: '肖邦',
    years: '1810 — 1849年',
    era: 'romantic',
    region: '波兰华沙，侨居巴黎',
    locationLabel: '波兰热拉佐瓦沃拉', locationKind: 'birthplace', longitude: 20.3116, latitude: 52.2579, birthRegion: 'europe',
    x: 52.6, y: 54, // 华沙
    avatar: '/avatars/chopin.png',
    intro: '「钢琴诗人」，一生几乎只为钢琴写作，作品中深植对故国波兰的眷恋。',
    works: '《革命练习曲》《降E大调夜曲》、二十四首前奏曲、玛祖卡与波罗乃兹舞曲。',
    note: '肖邦的创作与波兰文化及旅法经历密切相关。学习提示：比较玛祖卡、波罗乃兹与中国地方音乐的节奏特征，不把作品标题当作未经核实的创作故事。',
    sources: [{ title: '波兰肖邦研究所 · 肖邦生于热拉佐瓦沃拉', url: 'https://chopin.nifc.pl/en/chopin/osoba/1', supportsLocation: true }],
  },
  {
    id: 'debussy',
    name: '德彪西',
    years: '1862 — 1918年',
    era: 'modern20',
    region: '法国圣日耳曼昂莱，后居巴黎',
    locationLabel: '法国圣日耳曼昂莱', locationKind: 'birthplace', longitude: 2.0938, latitude: 48.8989, birthRegion: 'europe',
    x: 34.6, y: 65.5,
    avatar: '/avatars/debussy.png',
    intro: '印象主义音乐开创者，以色彩与光影重构和声语言，深受东方艺术影响。',
    works: '《月光》（贝加摩组曲）、《大海》《牧神午后前奏曲》《版画集》。',
    note: '《大海》写于1903至1905年，以三个交响素描组织声音。同期中国学堂乐歌与学校音乐教育发展，可对照音乐语言创新与教育传播。',
    sources: [{ title: '巴黎爱乐厅 · 德彪西生于圣日耳曼昂莱', url: 'https://basenationale.philharmoniedeparis.fr/0051746-biographie-de-claude-debussy.aspx', supportsLocation: true }, { title: '巴黎爱乐厅 ·《大海》作品档案与作曲家书信', url: 'https://pad.philharmoniedeparis.fr/0752348-la-mer-de-claude-debussy.aspx' }, SCHOOL_SONG_SOURCE],
  },
  {
    id: 'stravinsky',
    name: '斯特拉文斯基',
    years: '1882 — 1971年',
    era: 'modern20',
    region: '俄国，后居法国、美国',
    locationLabel: '俄国奥拉宁鲍姆（今罗蒙诺索夫）', locationKind: 'birthplace', longitude: 29.7725, latitude: 59.9107, birthRegion: 'europe',
    x: 59.2, y: 36.5, // 俄罗斯西部代表点
    avatar: '/avatars/stravinsky.png',
    intro: '20世纪最具影响力的作曲家之一，《春之祭》首演引发骚动，改写现代音乐语言。',
    works: '《春之祭》《火鸟》《彼得鲁什卡》，后期转向新古典主义与序列写作。',
    note: '《春之祭》首演（1913年）后不久，中国进入新文化运动时期，刘天华等人开始探索民族音乐的现代化道路。',
    sources: [{ title: '美国国会图书馆 · 斯特拉文斯基出生于奥拉宁鲍姆', url: 'https://findingaids.loc.gov/repositories/15/resources/1731', supportsLocation: true }, { title: '美国国会图书馆 ·《春之祭》1913年首演史料', url: 'https://www.loc.gov/loc/lcib/09078/rite.html' }, LIU_SOURCE],
  },
  {
    id: 'gershwin',
    name: '乔治·格什温',
    years: '1898 — 1937年',
    era: 'modern20',
    region: '美国纽约布鲁克林',
    locationLabel: '美国纽约布鲁克林', locationKind: 'birthplace', longitude: -73.9442, latitude: 40.6782, birthRegion: 'north-america',
    x: 31.5, y: 58,
    avatar: '',
    intro: '美国作曲家，将爵士语言、百老汇歌曲与音乐会传统带入同一片声音世界，是西方音乐在欧洲之外发展的重要代表。',
    works: '《蓝色狂想曲》《一个美国人在巴黎》、歌剧《波吉与贝丝》，以及多部百老汇音乐剧与歌曲。',
    note: '学习提示：西方音乐史并不等于欧洲地理史。格什温的创作说明移民城市、爵士乐与音乐会传统也共同塑造了20世纪音乐。',
    sources: [{ title: '美国国会图书馆 · 格什温生于纽约布鲁克林', url: 'https://findingaids.loc.gov/repositories/15/resources/6841', supportsLocation: true }, { title: '美国国会图书馆 · 格什温兄弟馆藏与作品概览', url: 'https://www.loc.gov/collections/george-and-ira-gershwin-treasures/about-this-collection/' }],
  },
]

export const EUROPE_COMPOSERS: Composer[] = almanac.map(entry => {
  const era = EUROPE_ERAS.find(item => item.almanacPeriod === entry.period)
  if (!era) throw new Error('未配置的西方音乐史分期：' + entry.period)
  const profile = westernProfiles.find(item => item.id === entry.id)
  const portrait = westernPortraits[entry.id]
  if (profile) return { ...profile, era: era.id, almanac: entry, portrait, avatar: portrait?.image ?? profile.avatar }

  const place = westernBirthplaces[entry.id]

  const { birthYear, deathYear } = entry
  const years = birthYear && deathYear ? `${birthYear} — ${deathYear}年`
    : birthYear ? `${birthYear}年生` : deathYear ? `${deathYear}年卒` : '生卒年未载'
  return {
    id: entry.id, name: entry.name, years, era: era.id, region: entry.country,
    intro: entry.role, works: entry.works, note: entry.notes, avatar: portrait?.image ?? '', portrait, almanac: entry,
    sources: place ? [
      { title: place.sourceTitle ?? '出生地资料', url: place.source, supportsLocation: true },
      { title: place.label + ' · 地理坐标', url: place.coordinateSource, supportsLocation: true },
    ] : [],
    ...(place && { locationKind: 'birthplace', locationLabel: place.label, longitude: place.longitude, latitude: place.latitude }),
  }
})
