# -*- coding: utf-8 -*-
"""把粉笔逻辑填空错题里的「选错辨析」抽出来，写成线上可直接读的 data/weeku/<date>.json

用法: python3 build_weeku.py 2026-12-14 [fenbi_dir]
输入: <fenbi_dir>/<YYYYMMDD>-clean.json   (postprocess 产物, 9 题)
      <fenbi_dir>/stems-<YYYYMMDD>.json  (重抓的完整题干, 含 [[B]] 空位标记)
输出: data/weeku/<date>.json + data/weeku/index.json
"""
import json, os, re, sys, time
from datetime import datetime

BLANK = re.compile(r'\[\[B\]\]')
CIRCLED = '①②③④⑤⑥⑦⑧⑨'

# 逐空辨析提示（key: ex|题号|空序）。新的一天没有提示时留空，页面会退化为「考点 + 正误」。
NOTES = {
    '1_3e_2l7fenb|7|1': '空后是“降低吸引力”，要的是“不敢来”：望而却步＝见难而退；敬而远之是心存敬畏地保持距离，主语对人不对岗位。',
    '1_3e_2l7fenb|7|2': '“对求职者___”是待人的态度：苛刻＝要求过高、条件过严；敷衍的对象是事情、职责，不用于对人。',
    '1_3e_2l7fenb|13|1': '后半句给了定义“看得远、想得深”，落在未来走向：趋势＝事物发展方向；眼界＝人所见的范围，是人的属性。',
    '1_3e_2l7fenb|13|2': '空后“发展建立在‘家底’上”，家底即自身长处：优势＝强于对方之处；边界＝范围界线，与家底不同义。',
    '1_3e_2l7f3se|3|1': '“面对生活的___”要一个坎坷、不平的境况：凹凸不平＝坑洼坎坷；徘徊歧路是人在岔路口犹疑，是一种行为。',
    '1_3e_2l7f3se|3|2': '与“满足现状”用顿号并列，都指不肯进取：因循守旧＝守着老一套不变；食古不化专指学古不能变通，限于学问。',
    '1_3e_2l7f3se|4|1': '“成为生活中的___”要一种心理状态：习以为常＝已视作平常；家常便饭是名词性比喻，多作“成了家常便饭”，与“成为生活中的”搭配不顺。',
    '1_3e_2l7f3se|4|2': '前有“种子扎根中国”的植物意象，后接“拔节生长”才接得上；日新月异写变化快，多形容面貌、技术。',
    '1_3e_2l7f3se|5|1': '与“部门”“分割化治理”并列，是行政体制术语：条块化＝按条条块块切分；碎片化指零散不完整，不指部门划分。',
    '1_3e_2l7f3se|5|2': '“充分___数据价值”是让既有价值发挥出来：释放＝放出潜能；挖掘是从无到有地开采，多配“潜力、数据”。',
    '1_3e_2l7f3se|5|3': '“极大___了社会服务流程”要变短、变少：缩减＝压缩减少；推动是向前推进，不能使流程变短。',
    '1_3e_2l7f3se|6|1': '“寻求情感共鸣”本就无处可寻：水中捞月＝捞取虚幻之物，白费力气；缘木求鱼错在方法方向，不强调“根本没有”。',
    '1_3e_2l7f3se|12|1': '前有“减负”“理顺流程”，要与“提高效率”同向：删繁就简＝去掉繁杂、使之简明；各司其职指各人管各自的事，与“明确责任”重复。',
    '1_3e_2l7f3se|13|1': '“塑造认知与向往”是长期无声的浸染：潜移默化＝不知不觉受感染而变；不知不觉只说不曾觉察，不含施加影响的过程。',
    '1_3e_2l7f3se|13|2': '“带动效应___”要评事实显著、大家都看得见：有目共睹；蔚为壮观形容景象盛大，不用于效应。',
    '1_3e_2l7ejom|3|1': '后文“共同成长的土壤发生变化，关系的重塑是自然规律”，说的是友谊依环境而生：情境性；阶段性只讲按阶段分段。',
    '1_3e_2l7ejom|3|2': '“坦然接受___的告别”要有分寸、体面：得体＝恰如其分；注定只表命定必然，说不出告别该有的分寸。',
    '1_3e_2l7ejom|5|1': '与“信手拈来”并列，都写熟稔轻松：驾轻就熟＝赶熟路、做熟事；“应付自如”带“应付”的对付色彩，褒义不足。',
    '1_3e_2l7ejom|5|2': '后文“讲深讲透讲活”是反义提示，毛病在内容空：空泛＝空洞不具体；晦涩指文字难懂，与“讲活”不对应。',
    '1_3e_2l7ejom|5|3': '与“心存顾虑、瞻前顾后”相反，要敢讲：理直气壮＝有理就敢讲；开诚布公侧重坦白无私，不解决“敢不敢”。',
    '1_3e_2l7ejom|6|1': '“坚韧品质”要目标坚定：咬定青山出自“咬定青山不放松”，写咬住目标；锲而不舍是通用坚持义，多配“精神、毅力”。',
    '1_3e_2l7ejom|6|2': '与“急于求成”同向并列：急功近利＝急于求眼前成效；好高骛远指目标定得过高，与“急于求成”不同向。',
    '1_3e_2l7ejom|10|1': '前有“面对质疑”，后有“积极回应”，毛病在敷衍打发：搪塞＝敷衍了事；推脱侧重推卸责任、不肯承担。',
    '1_3e_2ktn9e9|6|1': '“静静”是语气副词，先判“持续性”再判“高度”：伫立＝长时间站立，矗立只表高耸。',
    '1_3e_2ktn9e9|15|1': '衔接＝顺次相连（物与物）；对接＝两端精准匹配需求，“主动对接产业链”是固定说法。',
    '1_3e_2ktn9e9|15|2': '同频共振＝两端状态协同，主语是“产与教”；一举两全＝一个举措兼顾两面，主语是“举措”。',
    '1_3e_2ktfv8j|2|1': '配套＝与公示相配合的机制（横向配套）；后续＝时间上的先后，不指向配合关系。',
    '1_3e_2ktfv8j|2|2': '“但___的是”后接的是对事实的确认（有益实践、坚实一步），选毋庸置疑；振奋人心是鼓动情绪。',
    '1_3e_2ktfv8j|2|3': '护航＝保障发展；探索与后文“迈出坚实一步”语义重复。',
    '1_3e_2ktfv8j|8|1': '严谨＝流程严密有序（褒），与“营造智慧”同向；固定＝一成不变，与后文“创新精神”撞车。',
    '1_3e_2ktfv8j|8|2': '墨守成规＝固守旧规矩不肯改；泥古不化贬义更重且限定“拘泥古法”，此处只否定“死守”。',
    '1_3e_2ktfv8j|9|1': '以假乱真＝真假难辨，正对图灵测试；滥竽充数含“无本领冒充”的强贬义，与“答案是肯定的”相反。',
    '1_3e_2ktfv8j|9|2': '空前有“无法”，须填 AI 做不到的事：掌握（真正理解）≠ 模仿（AI 恰能做到）。',
    '1_3e_2kte484|1|1': '青黄不接＝人才新老断层，对象是“人”；难以为继的对象是事业、局面、资金。',
    '1_3e_2kte484|3|1': '“骨骼”只配僵化；流失是“有用的东西散失”，属生理概念，与骨骼错配。',
    '1_3e_2kte484|3|2': '整段是贬义批评（囚笼、战车、冷冰冰），凋敝＝衰败困苦，力度够；停滞是中性词。',
    '1_3e_2kte484|6|1': '肆意＝不顾一切、任性而为，正对“破坏生态环境”；盲目力度不足，只表“没规划”。',
    '1_3e_2kte484|6|2': '反义并列：前句“过度作为”，后句须“不作为”，敷衍了事；因陋就简是“将就条件”，与后文同向而非反义。',
    '1_3e_2ktaufd|2|1': '感召＝正向引领，“文化感召力”是固定搭配；感染只是情绪传染，层面不对。',
    '1_3e_2ktaufd|2|2': '“唯一没有中断的中华文明”是固定表述。',
    '1_3e_2ktaufd|2|3': '“璀璨厚重的中华文化”是固定表述。',
    '1_3e_2kv2v54|6|1': '空后是“能力”这类抽象属性，只有表状态危险的词落得上；“四面楚歌”说的是人受包围的处境。',
    '1_3e_2kv2v54|6|2': '主语是印刷文化与数字文化两股力量，要竞争义；“掣肘”是单向被拖住，写不出相互较量。',
    '1_3e_2kv2v54|12|1': '前有“为主线”，空处要与线条、条理的意象对得上；“底蕴”讲的是内里的厚度，不成线。',
    '1_3e_2kv2v54|12|2': '前有“沉浸式体验”，要的是慢慢渗进去的过程；“打动”是瞬间的情绪效果。',
    '1_3e_2kv08ri|10|1': '落点在“值得流传后世的学术精品”，考的是文稿与名号对不对得上，不是熬了多久。',
    '1_3e_2kv08ri|14|1': '空后接“人物故事”，后文又落到“富矿”，要的是数量多；“精妙绝伦”评的是精巧程度。',
    '1_3e_2kv08ri|14|2': '空与“蒸蒸日上”用顿号并列，必须同向写发展变化快；不能滑到气氛描写上去。',
}

# 逐空「为什么用正确项 / 为什么不用你选的词」（key 同 NOTES）
WHY = {
    '1_3e_2l7fenb|7|1': ('高素质劳动者看到权益不保，选择的是不敢进来，与“降低吸引力”直接咬合；',
                        '敬而远之是敬重而保持距离，态度里没有“不敢”，也不针对用工环境。'),
    '1_3e_2l7fenb|7|2': ('用人单位卡条件、抬门槛，正是“苛刻”对求职者的表现；',
                        '敷衍说的是做事糊弄，宾语是活儿，不能“对求职者敷衍”表苛刻。'),
    '1_3e_2l7fenb|13|1': ('题干自己下定义“看得远、想得深”，看的正是未来的走势；',
                        '眼界是人的视野宽窄，不能被“见”这个动作直接带出。'),
    '1_3e_2l7fenb|13|2': ('“家底”是自身的实力长处，发展要靠它；',
                        '边界是范围界线，知边界讲的是不越界，与“建立在”不同层。'),
    '1_3e_2l7f3se|3|1': ('生活给的是坑坑洼洼的境遇，与“泥泞”“挫败”同调；',
                        '徘徊歧路是人在选择上犹疑，主语得是人，不能是“面对生活”的境况。'),
    '1_3e_2l7f3se|3|2': ('与“满足现状”并列，落点是守旧不肯变；',
                        '食古不化限定在读古书、守古法，用于生活态度太窄。'),
    '1_3e_2l7f3se|4|1': ('“次日达”“拼一单”成了日常心理定式，已经是“习以为常”；',
                        '家常便饭是名词性比喻，说“成为生活中的家常便饭”才顺，此处缺“便饭”这一中心词。'),
    '1_3e_2l7f3se|4|2': ('前句是“种子扎根”，后句顺植物长势说拔节生长；',
                        '日新月异只写变化快，接不上“扎根中国”的种子意象。'),
    '1_3e_2l7f3se|5|1': ('部门按条条块块切分，正是“九龙治水”的体制根源；',
                        '碎片化讲信息零散，不能修饰“部门”这一组织层级。'),
    '1_3e_2l7f3se|5|2': ('数据价值本已存在，要做的是让它发挥出来；',
                        '挖掘强调从无到有开采，与“充分”连用不如“释放”贴切，且多配潜力。'),
    '1_3e_2l7f3se|5|3': ('流程环节减少，服务更快，缩减正对；',
                        '推动是向前推，推不出“流程变短”的结果。'),
    '1_3e_2l7f3se|6|1': ('作品背后本就没有人类情感，去里面找共鸣是捞水中月；',
                        '缘木求鱼重在方法错，题干的落点是“根本不存在”，不是路走错。'),
    '1_3e_2l7f3se|12|1': ('减负要的是去繁就简，与“提高效率”同向；',
                        '各司其职说的是分工，前文已“明确责任”，再说一遍成重复。'),
    '1_3e_2l7f3se|13|1': ('电影长期浸染观众认知，是无声的渐变过程；',
                        '不知不觉只表当事人没察觉，写不出“塑造”这一主动施加的影响。'),
    '1_3e_2l7f3se|13|2': ('“跟着电影去旅行”成风尚，效应之大大家都看得见；',
                        '蔚为壮观形容场面景象，不能作“效应”的谓语。'),
    '1_3e_2l7ejom|3|1': ('友谊随共同成长的土壤而生灭，是情境决定的；',
                        '阶段性只讲时间分段，解释不了“土壤一变关系就重塑”。'),
    '1_3e_2l7ejom|3|2': ('成熟是能坦然接受一场体面的告别，落点在分寸；',
                        '注定强调命定，与“坦然接受”搭配时说不出“体面”这层意思。'),
    '1_3e_2l7ejom|5|1': ('讲小道理顺手，是熟路熟事，与“信手拈来”同义并列；',
                        '应付自如的“应付”带对付、打发意味，与大道理要讲好的语境不合。'),
    '1_3e_2l7ejom|5|2': ('怕讲得空洞，官兵才听得乏味，后文“讲深讲透讲活”正是补救；',
                        '晦涩是字句难懂，大道理的问题不是难懂而是空。'),
    '1_3e_2l7ejom|5|3': ('顾虑的反面是敢讲，理直才能气壮；',
                        '开诚布公讲的是坦白无私，解决不了“敢不敢讲”。'),
    '1_3e_2l7ejom|6|1': ('“咬定青山不放松”正是咬住目标不放的坚韧；',
                        '锲而不舍是通用坚持义，缺“咬定”的目标指向，多配精神、毅力。'),
    '1_3e_2l7ejom|6|2': ('与“急于求成”并列，都是图快求近利；',
                        '好高骛远是目标定得虚高，与“急于求成”不是同一维度。'),
    '1_3e_2l7ejom|10|1': ('面对质疑只想着打发过去，正是搪塞；',
                        '推脱是把责任推开，题干要的是敷衍回应而非不肯担责。'),
    '1_3e_2ktn9e9|6|1': ('楼阁是“静静”待着不动，写的是停留时间，伫立正对；',
                        '矗立只写高耸，前文没有高度指向，“静静”也接不上“高耸”。'),
    '1_3e_2ktn9e9|15|1': ('“主动对接产业链”是固定说法，指两端接口精准匹配、需求对得上；',
                          '衔接指前后顺次相连的接续关系，不能说“主动衔接产业链”。'),
    '1_3e_2ktn9e9|15|2': ('主语是“产”与“教”两端，说的是两者步调一致、互相激发；',
                          '一举两全主语应是某项举措，讲一个动作兼顾两面，此处不是这个意思。'),
    '1_3e_2ktfv8j|2|1': ('要的是与公示并行、相互配合的审计问责机制；',
                         '后续只表时间上的先后，管不到“横向配合”这层关系。'),
    '1_3e_2ktfv8j|2|2': ('“但___的是”后面接的是确认事实（有益实践、坚实一步），毋庸置疑表事实确凿；',
                         '振奋人心是鼓动情绪的词，后文没有情绪描写，也与转折不合。'),
    '1_3e_2ktfv8j|2|3': ('填的是为数字经济高质量发展提供保障，护航＝保驾、保障；',
                         '探索与后文“迈出坚实一步”语义重复，也不含保障义。'),
    '1_3e_2ktfv8j|8|1': ('工序多而有序，与“营造智慧”同向，严谨合适；',
                         '固定＝一成不变，与后文“发挥创新精神”直接矛盾。'),
    '1_3e_2ktfv8j|8|2': ('此处只否定“死守老做法”，墨守成规程度适中、搭配自然；',
                         '泥古不化专指拘泥古法，贬义更重，而土楼匠人本就在改进，用“泥古”过重。'),
    '1_3e_2ktfv8j|9|1': ('诗能通过图灵测试，即真假难辨，正对“以假乱真”；',
                         '滥竽充数指无本领而冒充，含强贬义，与“答案是肯定的”肯定语气相反。'),
    '1_3e_2ktfv8j|9|2': ('空前有“无法”，要填 AI 做不到的事：真正理解并能运用；',
                         '模仿恰是 AI 能做到的，填进去与“露出破绽”的逻辑相反。'),
    '1_3e_2kte484|1|1': ('对象是“非遗传承人”，指新老接不上、后继无人；',
                         '难以为继说的是事业、局面、资金撑不下去，不能用来形容人。'),
    '1_3e_2kte484|3|1': ('“骨骼”搭配“僵化”，指失去活力、板结不动；',
                         '流失指有用的东西散失，是数量减少，与“骨骼”搭配不当。'),
    '1_3e_2kte484|3|2': ('全段是贬义批评，凋敝＝衰败困顿，力度与“囚笼、战车”相称；',
                         '停滞是中性的“不再前进”，贬义不足。'),
    '1_3e_2kte484|6|1': ('后接“破坏生态环境”，强调不顾一切地乱来；',
                         '盲目只表“没规划、没方向”，力度不够，也不含破坏性。'),
    '1_3e_2kte484|6|2': ('与前句“过度作为”构成反义并列，要的是“不作为、糊弄”；',
                         '因陋就简是就着简陋条件将就办事，方向与前句同向，构成不了反义。'),
    '1_3e_2ktaufd|2|1': ('“文化感召力”是固定搭配，指正向的引领、号召；',
                         '感染指情绪上的传染，接“力”成不了“感召”那层引领义。'),
    '1_3e_2ktaufd|2|2': ('“唯一没有中断的中华文明”是固定表述，与前半“文明史”呼应；',
                         '胜景指风景名胜，与“没有中断”不搭。'),
    '1_3e_2ktaufd|2|3': ('“璀璨厚重的中华文化”是固定搭配，与“文化史”呼应；',
                         '文明层级更大，与“璀璨厚重”的修饰习惯不符，且前文已用“文明”。'),
    '1_3e_2kv2v54|6|1': ('“岌岌可危”形容形势、地位危险到快要倾覆，可直接修饰“能力”的状态，且与后文“社会必须正视这个问题”同向；',
                        '“四面楚歌”指四面受敌、孤立无援，主语必须是被包围的人或团体，说“能力四面楚歌”搭配不成立。'),
    '1_3e_2kv2v54|6|2': ('“角力”本指较量力气，引申为两方相互竞争、博弈，正合印刷文化与数字文化彼此拉锯的语境；',
                        '“掣肘”是拉住胳膊、使人放不开手，只能写一方被另一方拖累，方向单向，接不出“相互”的意思。'),
    '1_3e_2kv2v54|12|1': ('“脉络”本指血管走向，引申为条理、头绪，“文化脉络”与“为主线”是同一套线性比喻，前后咬得住；',
                        '“底蕴”指内在的积淀与涵养，是厚度而非线路，与“主线”的比喻不在一个维度上。'),
    '1_3e_2kv2v54|12|2': ('“沁润”是渗进去、浸润，指像水一样慢慢滋养人心，正好接住“沉浸式体验”的过程感；',
                        '“打动”指使人感动，是一次性的情绪冲击，没有浸润的过程，与“沉浸式”不对应。'),
    '1_3e_2kv08ri|10|1': ('“名副其实”指名声与实际相符，国学典藏叫得响、内容也撑得住，正对应“值得流传后世的学术精品”；',
                        '“历久弥新”强调经历长久岁月仍然新鲜，讲的是时间效果，文段没有“久”的对照，落不到名实相符上。'),
    '1_3e_2kv08ri|14|1': ('“浩如烟海”形容典籍、篇目多得数不清，正对上“丰富历史事件”“可供取材的富矿”；',
                        '“精妙绝伦”指精巧美妙到极点，评的是质量，接不出“多得像矿”的取之不尽的意味。'),
    '1_3e_2kv08ri|14|2': ('“日新月异”指每天每月都有新变化，与“蒸蒸日上”构成近义并列，共同写发展之快；',
                        '“其乐融融”形容相处和睦愉快的气氛，只写情绪，写不出发展的速度和变化。'),
}


def split_words(s):
    return [w for w in re.split(r'[\s，、]+', s.strip()) if w]


DEFS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'mean.json.gz')


def load_defs(path=DEFS_PATH):
    """站内释义库 word -> 释义，用于错题卡片直接显示「意思」，不必加载 5.8MB 语料。"""
    out = {}
    try:
        import gzip
        d = json.load(gzip.open(path, 'rt', encoding='utf-8'))
        if isinstance(d, dict):
            out.update(d)
    except Exception:
        pass
    # 站内 mean 库没收的常用实词，用本地补充表兜底
    extra = os.path.join(os.path.dirname(path), 'defs-extra.json')
    try:
        e = json.load(open(extra, encoding='utf-8'))
        if isinstance(e, dict):
            for k, v in e.items():
                out[k] = v
    except Exception:
        pass
    return out


def load_stem_map(stems_path):
    """返回 {(ex, no): (题干带 [[B]] 的材料文本, 选项文本 list)}"""
    out = {}
    if not os.path.exists(stems_path):
        return out
    data = json.load(open(stems_path, encoding='utf-8'))
    for ex, rows in data.items():
        for r in rows:
            lines = [l.strip() for l in (r.get('stem') or '').split('\n') if l.strip()]
            if not lines:
                continue
            # 材料 = 指导语之前的全部段落（不能只取最长一行，否则题干前半段会丢）
            idx = None
            for i, l in enumerate(lines):
                if re.match(r'^(依次)?填[入到]', l) or re.match(r'^(请)?(选择|选出|最适合|最恰当)', l):
                    idx = i
                    break
            if idx is None:
                mat_lines = lines
            else:
                pre = lines[:idx]
                if pre:
                    mat_lines = pre
                else:   # 指导语在最前面（少见的排版），取后面带空位的段落
                    mat_lines = [l for l in lines[idx + 1:]
                                 if '[[B]]' in l or re.search(r'（[\s\u3000]{1,}）', l)] or lines[:1]
            material = ''.join(mat_lines)
            # 空括号也当空位，先统一成 [[B]]
            material = re.sub(r'（[\s\u3000]{1,}）', '[[B]]', material)
            # 部分解析页空位是连续下划线，统一成 [[B]]
            material = re.sub(r'_{2,}', '[[B]]', material)
            # 引号里的连续空格也是空位
            material = re.sub(r'[ \u3000]{3,}', '[[B]]', material)
            out[(ex, r.get('no', '').rstrip('.'))] = material
    return out


def build(date_str, fenbi_dir, out_dir):
    d = datetime.strptime(date_str, '%Y-%m-%d')
    tag = d.strftime('%Y%m%d')
    clean = json.load(open(os.path.join(fenbi_dir, '%s-clean.json' % tag), encoding='utf-8'))
    stems = load_stem_map(os.path.join(fenbi_dir, 'stems-%s.json' % tag))
    DEFS = load_defs()

    pairs = []
    idx = 0
    for q in clean.get('questions', []):
        ex = q['ex']
        no = str(q.get('no', '')).rstrip('.')
        kind = q.get('kind', '')
        kp = q.get('point', '')
        names = ['A', 'B', 'C', 'D']
        otexts = q.get('opts') or []
        if len(otexts) != 4:
            continue
        optwords = [split_words(t) for t in otexts]
        nblank = max(len(w) for w in optwords)
        ci = names.index(q['correct'].strip().upper()) if q['correct'].strip().upper() in names else -1
        mi = names.index(q['mine'].strip().upper()) if str(q.get('mine', '')).strip().upper() in names else -1
        if ci < 0:
            continue

        material = stems.get((ex, no)) or ''
        if not material:
            material = re.sub(r'(依次填入|填入)[^。]*$', '', q.get('stem', '')).strip()
            material = re.sub(r'\s+', '[[B]]', material)

        # 空位编号
        cnt = [0]
        def rep(m):
            i = cnt[0]; cnt[0] += 1
            return '___%s___' % (CIRCLED[i] if i < len(CIRCLED) else str(i + 1))
        shown = BLANK.sub(rep, material)
        if cnt[0] < nblank:   # 材料里标记不足，用末尾补
            shown += ' ' + ' '.join('___%s___' % (CIRCLED[i] if i < len(CIRCLED) else str(i + 1))
                                    for i in range(cnt[0], nblank)) + '　'
        blanks_marked = cnt[0] if cnt[0] >= nblank else nblank

        for b in range(nblank):
            if b >= len(optwords[ci]) or (mi >= 0 and b >= len(optwords[mi])):
                continue
            w = optwords[ci][b]
            alt = optwords[mi][b] if mi >= 0 else ''
            if not w or (alt == w):
                continue
            idx += 1
            pairs.append({
                'id': '%s-%d' % (tag, idx),
                'q': ex,
                'no': int(no) if no.isdigit() else no,
                'noLabel': no + '.',
                'kind': kind,
                'kp': kp,
                'blank': b + 1,
                'blanks': blanks_marked,
                'w': w,
                'alt': alt,
                'defs': {x: DEFS.get(x, '') for x in (w, alt) if x},
                'opts': [o[b] if b < len(o) else '' for o in optwords],
                'correctIdx': q['correct'].strip().upper(),
                'mineIdx': str(q.get('mine', '')).strip().upper(),
                'stem': shown,
                'note': NOTES.get('%s|%s|%d' % (ex, no, b + 1), ''),
                'why': dict(zip(('ok', 'no'), WHY.get('%s|%s|%d' % (ex, no, b + 1), ('', '')))),
                'rate': q.get('rate', ''),
                'tsec': q.get('tsec', 0),
                'source': q.get('source', ''),
            })

    if not pairs:
        raise SystemExit('没有抽到辨析对，检查输入')

    words = {}
    for p in pairs:
        for role, w in (('correct', p['w']), ('chosen', p['alt'])):
            if not w:
                continue
            it = words.setdefault(w, {'word': w, 'correct': 0, 'chosen': 0, 'pairs': []})
            it[role] += 1
            it['pairs'].append(p['id'])

    os.makedirs(out_dir, exist_ok=True)
    day = {
        'date': date_str,
        'weekday': ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][d.weekday()],
        'label': '粉笔 · 言语专项（%d 题）' % len(clean.get('questions', [])),
        'pairs': pairs,
        'words': sorted(words.values(), key=lambda x: (-(x['correct'] + x['chosen']), x['word'])),
        'built': time.strftime('%Y-%m-%d %H:%M'),
        'ver': tag + time.strftime('%H%M'),
    }
    fp = os.path.join(out_dir, date_str + '.json')
    json.dump(day, open(fp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    # 重建索引
    days = []
    for f in sorted(os.listdir(out_dir)):
        m = re.match(r'^(\d{4}-\d{2}-\d{2})\.json$', f)
        if not m:
            continue
        try:
            j = json.load(open(os.path.join(out_dir, f), encoding='utf-8'))
        except Exception:
            continue
        days.append({
            'd': m.group(1),
            'weekday': j.get('weekday', ''),
            'label': j.get('label', ''),
            'pairs': len(j.get('pairs', [])),
            'words': len(j.get('words', [])),
        })
    days.sort(key=lambda x: x['d'], reverse=True)
    index = {'ver': time.strftime('%Y%m%d%H%M'), 'days': days,
             'totalPairs': sum(x['pairs'] for x in days),
             'totalWords': sum(x['words'] for x in days)}
    json.dump(index, open(os.path.join(out_dir, 'index.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))

    print('OK %s: %d 组辨析 / %d 个词 / 累计 %d 天 %d 组'
          % (date_str, len(pairs), len(words), len(days), index['totalPairs']))
    return day, index


if __name__ == '__main__':
    date_str = sys.argv[1] if len(sys.argv) > 1 else time.strftime('%Y-%m-%d')
    base = os.path.dirname(os.path.abspath(__file__))
    fenbi_dir = sys.argv[2] if len(sys.argv) > 2 else '/home/user/Doubao/chats/38456422327732738/fenbi'
    build(date_str, fenbi_dir, os.path.join(base, 'data', 'weeku'))
