# 密码本

给 iPhone 用的账号密码记录本。用 Safari 打开 https://guochenn.github.io/mimaben/ ，添加到主屏幕后使用。

- 记录只存在手机里，页面代码不能向外发送数据（见 `index.html` 里的 Content-Security-Policy）。
- 记录没有加密，靠 iPhone 本身的锁屏保护。
- 改了文件要把 `sw.js` 里的 `CACHE` 版本号加一，手机上才会更新。
