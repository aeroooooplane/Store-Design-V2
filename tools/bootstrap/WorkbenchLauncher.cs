using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

class Workbench : ApplicationContext {
    const string Address = "http://127.0.0.1:5278/";
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Process child = new Process();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly EventWaitHandle openAgain;
    readonly Form splash = new Form();
    readonly Label message = new Label();
    readonly Stopwatch elapsed = Stopwatch.StartNew();
    volatile bool ready;
    volatile string error = "";
    bool opened, stopping;
    readonly bool check;
    static void Alert(string s) {
        MessageBox.Show(s,"门店空间设计工作台 V2",MessageBoxButtons.OK,MessageBoxIcon.Warning);
    }
    void Open() {
        if (!ready || stopping || child.HasExited) return;
        try { Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true }); }
        catch { Alert("网页已启动，请在浏览器中打开 " + Address); }
    }
    void Stop() {
        if (stopping) return;
        stopping=true;
        tray.Text="正在关闭工作台";
        message.Text="正在保存并关闭服务…";
        try { child.StandardInput.WriteLine("stop"); child.StandardInput.Close(); } catch {}
    }
    void Tick(object sender, EventArgs ev) {
        if (child.HasExited) {
            timer.Stop();
            child.WaitForExit();
            tray.Visible=false;
            tray.Dispose();
            splash.Dispose();
            int code=child.ExitCode;
            if (!stopping || code!=0) {
                Environment.ExitCode=1;
                if(!check) Alert(error.Length==0 ? "服务已停止。请检查 Node.js 24 和 V2 依赖后重试。" :
                    error.Contains("EADDRINUSE") ? "端口 3078 或 5278 已被占用。为保护数据，未重复启动服务。" : error);
            }
            child.Dispose();
            ExitThread();
            return;
        }
        if (stopping) return;
        bool requested=openAgain.WaitOne(0);
        if (ready && !opened) {
            opened=true;
            splash.Hide();
            tray.Text="门店空间设计工作台 V2";
            if(check) Stop(); else Open();
        } else if(ready && requested) Open();
        else if(!ready && elapsed.Elapsed.TotalSeconds>120) {
            error="启动超时，请检查依赖和数据库状态。";
            if(!check) Alert(error);
            Environment.ExitCode=1;
            Stop();
        }
    }
    Workbench(EventWaitHandle signal,bool testing) {
        openAgain=signal;
        check=testing;
        string root=AppDomain.CurrentDomain.BaseDirectory;
        var icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var menu=new ContextMenuStrip();
        menu.Items.Add("打开工作台",null,delegate{Open();});
        menu.Items.Add("退出并停止服务",null,delegate{Stop();});
        tray.Icon=icon;
        tray.Text="正在启动工作台";
        tray.ContextMenuStrip=menu;
        tray.DoubleClick+=delegate{Open();};
        splash.Text="门店空间设计工作台 V2";
        splash.Icon=icon;
        splash.StartPosition=FormStartPosition.CenterScreen;
        splash.FormBorderStyle=FormBorderStyle.FixedDialog;
        splash.ControlBox=false;
        splash.ClientSize=new Size(380,100);
        splash.BackColor=Color.White;
        message.Text="正在启动工作台，请稍候…";
        message.TextAlign=ContentAlignment.MiddleCenter;
        message.Font=new Font("Microsoft YaHei UI",11);
        message.Dock=DockStyle.Fill;
        splash.Controls.Add(message);
        if(!check) { tray.Visible=true; splash.Show(); }
        var start=new ProcessStartInfo("node.exe","tools/bootstrap/start-workbench.mjs");
        start.WorkingDirectory=root;
        start.CreateNoWindow=true;
        start.UseShellExecute=false;
        start.RedirectStandardInput=true;
        start.RedirectStandardOutput=true;
        start.RedirectStandardError=true;
        start.StandardOutputEncoding=Encoding.UTF8;
        start.StandardErrorEncoding=Encoding.UTF8;
        child.StartInfo=start;
        child.OutputDataReceived+=delegate(object s,DataReceivedEventArgs e){if(e.Data=="V2_READY") ready=true;};
        child.ErrorDataReceived+=delegate(object s,DataReceivedEventArgs e){
            if(e.Data!=null && e.Data.StartsWith("V2_ERROR ")) error=e.Data.Substring(9);
        };
        child.Start();
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
        timer.Interval=200;
        timer.Tick+=Tick;
        timer.Start();
    }
    [STAThread]
    static void Main(string[] args) {
        bool check=args.Length==1 && args[0]=="--check";
        Application.EnableVisualStyles();
        bool created;
        using(var single=new Mutex(true,@"Local\StoreDesignV2_5278",out created))
        using(var open=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\StoreDesignV2_Open_5278")) {
            if (!created) { if(check) Environment.ExitCode=2; else open.Set(); return; }
            try {
                if(!File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"tools","bootstrap","start-workbench.mjs")))
                    throw new Exception("请把启动程序放回工作台根目录。");
                Application.Run(new Workbench(open,check));
            } catch(Exception e) {
                Environment.ExitCode=1;
                if (!check) Alert("无法启动工作台，请检查 Node.js 24 及程序目录。\n"+e.Message);
            } finally {single.ReleaseMutex();}
        }
    }
}
