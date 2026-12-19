# 文章组件

在 `index.mdx` 中使用，每个标签单独成段。路径从当前条目目录算起，JSON 内的文件名同样从条目目录算起。模型内部 URI 以模型文件为基准。条目跳转参数 `target` 使用永久 ID，可在正式库 `entries.json` 或演示库 `examples/entries.json` 里查找。示例中的文件名和目标 ID 仅说明写法，请替换为当前库中的实际素材和 ID。未注明的可选文字默认为空。数据和媒体原件保持原样，站点仅使用引用到的文件或渲染后的数据。

## 图片与图集

~~~mdx
<Figure src="./ocean.svg" alt="海面下的鲸" caption="鲸的侧面轮廓" credit="自制示意图" />
~~~

`src` 必填。`alt` 缺省时使用「插图」，推荐填写能描述图中内容的短句。`caption` 是图注，`credit` 是署名，`source` 可填 HTTP 或 HTTPS 出处链接。普通 Markdown 也支持 `![图形说明](./side.svg)`。点击图片放大，Esc 关闭后焦点回到原图。

~~~mdx
<Gallery src="./gallery.json" />
~~~

`src` 指向非空数组。每项必填 `src` 和 `alt`，`caption` 缺省时使用替代文本。图集默认第一张，支持缩略图和左右方向键。可以为整组加 `caption`。

~~~json
[
  {"src":"./side.svg","alt":"侧面示意"},
  {"src":"./tail.svg","alt":"尾部示意","caption":"观察尾部"}
]
~~~

## 音频和视频

~~~mdx
<Audio src="./music.wav" title="三个音的短句" transcript="依次响起三个逐渐升高的合成音。" />
~~~

音频的三个参数都必填。`transcript` 填文字稿或非语言声音说明。默认不自动播放，使用浏览器的音量和进度控制。

~~~mdx
<Video src="./train.webm" poster="./poster.png" captions="./train.vtt" caption="三站演示线路" />
~~~

视频必填 `src` 和 `poster`。`captions` 是可选中文 WebVTT 字幕文件，提供后默认开启。`caption` 可填内容摘要。音视频均使用原生控件、预加载元数据和本地下载链接。具体编解码和全屏能力取决于浏览器。

## 交互图与模拟

~~~mdx
<Diagram src="./rotation.svg" alt="转轴与外缘" hotspots="./hotspots.json" />
~~~

必填示意图、替代文本和热点 JSON。`caption` 为可选图注。使用可信 SVG，热点以图像左上角为原点，`x`、`y` 为 0 到 100 的百分数。每项的 `title`、`description` 也必填，`target` 可选，填站内 ID。点击或按 Enter 激活编号，关闭脚本时保留文字列表。

~~~json
[{"x":50,"y":17,"title":"转轴","description":"轴线穿过圆心。","target":"gear"}]
~~~

~~~mdx
<Simulation type="wave" frequency={1} amplitude={0.75} />
~~~

当前注册的 `type` 是 `wave`。`frequency` 默认为 1 Hz，范围 0.25 至 5，控件步长 0.25。`amplitude` 默认为 0.75，范围 0 至 1，控件步长 0.05。`caption` 默认解释参数。画面横轴覆盖两秒，减少动态效果时初始暂停。复位恢复文章中的参数。

## 图表

~~~mdx
<Chart src="./speed.json" type="line" x="time" y="rpm" xLabel="时间（秒）" yLabel="转速（转/分）" />
~~~

`src` 提供 JSON 对象数组，`type` 必填 `line` 或 `bar`，`x` 和 `y` 是必填的字段名。`xLabel`、`yLabel` 默认取字段名，建议写明单位。`caption` 默认显示横轴名称。横轴可用文字或数值，纵轴为数值。缺列或空值会提示并留出数据表。移动指针或用 Tab 聚焦数据点读取数值。

~~~json
[{"time":0,"rpm":0},{"time":1,"rpm":8},{"time":2,"rpm":15}]
~~~

## 时间轴与条目卡片

~~~mdx
<Timeline src="./times.json" />
~~~

`src` 必填。每项必填 `time`、`title`、`description`，可选 `target`。以时间文字自然排序，推荐统一使用 ISO 日期或同一天的 24 小时时间。详情初始折叠。

~~~json
[{"time":"08:00","title":"星湖","description":"小车离开发车站。","target":"gear"}]
~~~

~~~mdx
<EntryCard target="rotation" />
~~~

`target` 必填，填写索引中的永久 ID。自动读取目标标题、路径、摘要。

## 三维模型

~~~mdx
<Model3D src="./gear.glb" poster="./gear.svg" alt="一对平行转轴的齿轮"
  parts="./parts.json" caption="运动示意。拖动转动视角，点击齿轮查看部件。" />
~~~

`src`、`poster`、`alt` 必填。`caption` 默认为 `alt`。不填 `parts` 时仍可观察模型和播放已有片段。推荐自包含 GLB 2.0。外部 BIN 和贴图须一并保留，大小写正确。当前没有内置 Draco、Meshopt 或 KTX2 解码器，请导出未使用这些扩展的文件。

~~~json
{
  "parts": [
    {
      "node":"GearSmall",
      "label":"小齿轮",
      "description":"观察标记点。",
      "target":"rotation"
    }
  ]
}
~~~

`parts` 为数组。每项必填唯一 `node`、`label` 和 `description`，可选 `target`。同名时提供从场景根以下开始的完整节点路径，如 `Frame/GearSmall`。同一层仍有歧义时，先在建模文件中改名。请保持模型原始坐标、比例和节点层次。

点击加载后才请求渲染代码和模型。首次打开时动画停在起点，默认 1 倍速、循环播放。静态模型不显示动画栏。拖动旋转，右键拖动平移，滚轮缩放。触屏先点「启用手势」，结束后点「恢复滚动」。点击部件或用键盘选择列表项，再隐藏、单独显示、恢复全部或进入关联文章。关闭模型释放当前实例。没有 WebGL 2 或载入失败时仍能看图和部件文字，可重试。

### 多个节点共用一条说明

在部件中用 `also` 列出额外节点路径。点选其中任何一个节点都会选中整组。若同时登记了车轮及其内部的反光片，点中反光片时优先选它。一个节点只能绑定一次。

### 手动调节

在部件 JSON 的顶层加入 `sliders`，即可用独立滑杆控制多个片段。每个 `clip` 对应模型中唯一的动画名称，也用作滑杆标签。把需要同时操作的片段导出为互不覆盖的轨道。`min` 和 `max` 线性对应片段首尾，`initial` 是初始值，`unit` 可省略。

~~~json
{
  "sliders": [
    {"clip":"转向","min":-24,"max":24,"initial":0,"unit":"°"},
    {"clip":"踩踏","min":0,"max":360,"initial":0,"unit":"°"}
  ],
  "parts": [
    {"node":"FrontReflector1","also":["FrontReflector0"],"label":"辐条反光片","description":"固定在车轮辐条上。"}
  ]
}
~~~

手动模式不自动播放。加载后直接拖动旋转，滚轮以指针位置为中心缩放，右键拖动平移。手机上用双指缩放或平移。在模型外滑动可滚动页面。复位会还原视角、滑杆和部件可见性。

手动模型可在部件 JSON 顶层添加 `flight` 来启用「灰尘视角」。`pose` 按滑杆顺序指定漫游时的完整模型姿态，退出后还原原值。`frame` 指向均匀缩放的根节点，使用该节点的局部坐标和单位，Y 轴向上。每个机位用 `eye` 指定位置、`target` 指定朝向，进入时使用首个机位。请为机位预留半径 `radius` 的空间。碰撞使用该节点下组装好的静态三角面，包括玻璃，窗框和墙之间应封闭。

~~~json
{
  "flight": {
    "frame": "Room",
    "radius": 0.01,
    "pose": [0, 250],
    "views": [
      { "label": "门口", "eye": [0, 1.5, 2], "target": [0, 1.5, 0] }
    ]
  }
}
~~~
