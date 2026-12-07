var timeInterval = 30;
var timeVideo = 0;
var adSetVedioCall = null;
setInterval(function () {
    if (timeInterval > 0) {
        timeInterval--;
    }
    if (timeVideo > 0) {
        timeVideo--;
    }
}, 1000)
function adSetInter() {
    console.log('=========播放插屏')
    if (timeInterval > 0) {
        console.log("时间间隔未到" + timeInterval);
        return;
    }
    console.log('=========播放插屏成功');
    timeInterval = 30;
    window.parent.postMessage("next", "*");
    // 定义iframe通信对象MIAD_NEXT
    window.parent.MIAD_NEXT = {};
    // 插屏广告播放成功
    window.parent.MIAD_NEXT._callback = function () {
        console.log('success')
    };
    // 插屏广告播放失败(注意原因可能是频次太快,建议在failback也能继续游戏流程)
    window.parent.MIAD_NEXT._failback = function () {
        console.log('failed')
    };
}
//视频广告
var ifShowTips = false;
function adSetVideo(call) {
    ifShowTips = true;
    console.log('播放视频');
    if (timeVideo > 0) {
        console.log("视频时间间隔未到" + timeVideo);
        call(false);
        showAdTips();
        ifShowTips = false;
        return;
    }
    timeVideo = 5;
    window.parent.postMessage("reward", "*");
    // 定义iframe通信对象MIAD
    window.parent.MIAD = {};
    // 定义激励视频播放完成 发放奖励
    window.parent.MIAD._callback = function () {
        console.log('success')
        call(true);
    };
    // 定义激励视频播放失败 不发放奖励
    window.parent.MIAD._failback = function () {
        console.log("-=========guanggshib")
        showAdTips();
        call(false);
    };
}
var canShowTips = true;
function showAdTips() {
    if (!canShowTips) return;
    if (!ifShowTips) return;
    canShowTips = false;
    document.getElementById("adTips").style.display = "block";
    setTimeout(function () {
        canShowTips = true;
        document.getElementById("adTips").style.display = "none";
    }, 1500)
}