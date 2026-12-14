# 幻影坦克：使用与兼容性

1. 在网页版打开「幻影坦克」，导入亮底显示的表图和深底显示的里图。
2. 看两种底色的实际预览，再导出透明 PNG。必要时导出不透明对照图。
3. 如果要核对平台是否保留透明度，从接收端保存图片文件，再拿回工具查看；截图不能作为原文件的证据。

PNG 不认识“点开”“缩放”或深色模式，只记录像素与透明度。要看见两种画面，查看器既要保留透明通道，又要给图片换背景。压成 JPG、截图或压平成固定背景后，即使把文件扩展名改回 PNG，也不能恢复另一个画面。

| 场景 | 建议 |
| --- | --- |
| QQ 聊天 | 先在自己的聊天里试。尽量用「文件」发送导出的原始 PNG，再在支持换底色的查看器打开。聊天缩略图与大图是否换底，取决于所用客户端和主题。 |
| 微信聊天 | 优先作为文件传送；普通发图或界面强制垫底可能失效。接收端回存并检测，不要只看“原图”字样。 |
| 小红书图文、微信朋友圈 | 优先使用不透明对照图。可以显示两个画面，但不是单张点开变图。没有跨版本、跨机型的原生双层图保证。 |

以上是使用建议，不是对三个 App 各版本的实机认证。PNG 内含两个画面的信息，不适合作为保密、匿名化或遮盖隐私的手段。

## 参考项目与规范

实现独立编写，未加入第三方工具或服务作为运行依赖。参考项目各有侧重：

- 纯前端工作流与两套背景的同图预览：[Samarium150/mirage-tank-images](https://github.com/Samarium150/mirage-tank-images)、[PhantomTankFactory](https://github.com/YamaArashiHZ/PhantomTankFactory)。
- 内外层亮度、大小与配色的取舍：[MirageTankGo](https://github.com/Aloxaf/MirageTankGo)、[colorful-tank](https://github.com/jimieguang/colorful-tank)、[Mirage_Colored](https://github.com/TankFactory/Mirage_Colored)、[MirageTank UWP](https://github.com/Ebola-Chan-bot/MirageTank)、[HideInfo 的彩色示例](https://github.com/guofei9987/HideInfo)。
- PNG 完整性、预览与实际原图的区分：[mirage-tank-creator](https://github.com/gnipbao/mirage-tank-creator)、[Mirage_Cloak](https://github.com/TankFactory/Mirage_Cloak)；没有复制 GPL 项目的代码。
- 透明通道行为：[W3C PNG 规范](https://www.w3.org/TR/png-3/)、[W3C 图层合成规范](https://www.w3.org/TR/compositing-1/)、[WebP 容器规范](https://developers.google.com/speed/webp/docs/riff_container)。
