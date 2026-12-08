using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows.Forms;

internal static class Program {
 const string Repo = "https://github.com/yozorosoro/Motion_Sozai_Tool/releases/download/";
 const string Feed = "https://raw.githubusercontent.com/yozorosoro/Motion_Sozai_Tool/main/update.json";
 const string Id = "com.yosora.motionsozai";
 [STAThread] static void Main() { ApplicationConfiguration.Initialize(); Application.Run(new UpdateForm()); }
 sealed class UpdateForm : Form {
  readonly Label status = new() { Dock = DockStyle.Top, Height = 75, Text = "更新を確認します" };
  readonly ProgressBar progress = new() { Dock = DockStyle.Top, Height = 24 };
  readonly Button start = new() { Dock = DockStyle.Bottom, Text = "更新を確認", Height = 42 };
  bool busy;
  public UpdateForm() {
   Text = "Motion Sozai Updater (UPIA)"; Width = 480; Height = 220; StartPosition = FormStartPosition.CenterScreen;
   Controls.Add(start); Controls.Add(progress); Controls.Add(status);
   start.Click += async (_,_) => await Run();
   FormClosing += (_,e) => { if(busy) e.Cancel = true; };
  }
  static string Read(JsonElement j,string key) => j.GetProperty(key).GetString() ?? throw new IOException("Invalid metadata");
  static JsonElement Manifest(string root) => JsonDocument.Parse(File.ReadAllText(Path.Combine(root,"manifest.json"))).RootElement.Clone();
  static bool PremiereRunning() => Process.GetProcesses().Any(p => p.ProcessName.StartsWith("Adobe Premiere Pro",StringComparison.OrdinalIgnoreCase));
  static string ResolveRoot(string root) {
   if(File.Exists(Path.Combine(root,"manifest.json")) && Read(Manifest(root),"id")==Id)return root;
   var candidates=new List<(string Path,Version Version)>();
   foreach(string basePath in new[]{Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)}) {
    string external=Path.Combine(basePath,"Adobe","UXP","Plugins","External");
    if(!Directory.Exists(external))continue;
    foreach(string path in Directory.GetDirectories(external,Id+"_*"))try{var m=Manifest(path);if(Read(m,"id")==Id&&Version.TryParse(Read(m,"version"),out var v))candidates.Add((path,v));}catch{}
   }
   if(candidates.Count==0)throw new IOException("Motion Sozai Toolのインストール先が見つかりません");
   if(candidates.Count>1)throw new IOException("複数のインストール先があります。更新対象のフォルダ内からEXEを起動してください。");
   return candidates[0].Path;
  }
  static string Installer() {
   string path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),"Adobe","Adobe Desktop Common","RemoteComponents","UPI","UnifiedPluginInstallerAgent","UnifiedPluginInstallerAgent.exe");
   if(!File.Exists(path))throw new IOException("Adobe公式インストーラーが見つかりません: "+path);
   return path;
  }
  async Task Run() {
   busy=true; start.Enabled=false; string? work=null; string? backup=null;
   var changed=new List<string>(); string root=AppContext.BaseDirectory;
   try {
    root=ResolveRoot(root); var installed=Manifest(root); if(Read(installed,"id")!=Id) throw new IOException("プラグイン本体のフォルダで起動してください");
    using var http=new HttpClient { Timeout=TimeSpan.FromMinutes(5) };
    http.DefaultRequestHeaders.UserAgent.ParseAdd("MotionSozaiUpdater/0.9.7");
    http.DefaultRequestHeaders.CacheControl=new System.Net.Http.Headers.CacheControlHeaderValue{NoCache=true,NoStore=true};
    const string api="https://api.github.com/repos/yozorosoro/Motion_Sozai_Tool";
    async Task<JsonElement> Fetch(string address){using var doc=JsonDocument.Parse(await http.GetStringAsync(address+"?t="+DateTime.UtcNow.Ticks));return doc.RootElement.Clone();}
    var release=await Fetch(api+"/releases/latest");
    string tag=Read(release,"tag_name");
    if(!Regex.IsMatch(tag,@"^v\d{1,6}\.\d{1,6}\.\d{1,6}$"))throw new IOException("不正なリリース情報");
    string expected=tag[1..];
    JsonElement feed=default;
    try{feed=await Fetch(Feed);}catch{}
    if(feed.ValueKind!=JsonValueKind.Object||!feed.TryGetProperty("version",out var fv)||fv.GetString()!=expected){
     string metadata=Repo+tag+"/update.json";
     if(release.GetProperty("assets").EnumerateArray().Any(a=>Read(a,"name")=="update.json"&&Read(a,"browser_download_url")==metadata))feed=await Fetch(metadata);
     else{var contents=await Fetch(api+"/contents/update.json");string address=Read(contents,"download_url");if(!address.StartsWith(Feed,StringComparison.Ordinal))throw new IOException("更新情報URL不正");feed=await Fetch(address);}
    }
    if(Read(feed,"version")!=expected)throw new IOException("公開情報が一致しません。再試行してください。");
    status.Text="更新情報確認: "+expected;
    string version=Read(feed,"version"), hash=Read(feed,"sha256");
    if(feed.GetProperty("schema").GetInt32()!=1 || !Regex.IsMatch(version,@"^\d{1,6}\.\d{1,6}\.\d{1,6}$") || !Regex.IsMatch(hash,@"\A[a-fA-F0-9]{64}\z")) throw new IOException("不正な更新情報");
    if(Version.Parse(version)<=Version.Parse(Read(installed,"version"))) {status.Text="最新版です";return;}
    bool ccx=(File.Exists(Path.Combine(root,"distribution.txt")) && File.ReadAllText(Path.Combine(root,"distribution.txt")).Trim()=="ccx") || Path.GetFileName(Path.GetDirectoryName(root)).Equals("External",StringComparison.OrdinalIgnoreCase);
    string url=Repo+"v"+version+"/Motion_Sozai_Tool_v"+version+(ccx?".ccx":".zip");
    if(ccx){hash=Read(feed,"ccxSha256");if(Read(feed,"ccx")!=url||!Regex.IsMatch(hash,@"\A[a-fA-F0-9]{64}\z"))throw new IOException("不正なCCX更新情報");}
    if(!ccx && Read(feed,"package")!=url) throw new IOException("不正な配布URL");
    if(MessageBox.Show("v"+version+" に更新しますか？","更新",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
    work=Path.Combine(Path.GetTempPath(),"MotionSozai-"+Guid.NewGuid()); Directory.CreateDirectory(work);
    string zip=Path.Combine(work,ccx?"update.ccx":"update.zip"), stage=Path.Combine(work,"stage"); Directory.CreateDirectory(stage);
    status.Text="ダウンロード中...";
    using(var response=await http.GetAsync(url,HttpCompletionOption.ResponseHeadersRead)) {
     response.EnsureSuccessStatusCode(); long total=response.Content.Headers.ContentLength??0, done=0;
     using var input=await response.Content.ReadAsStreamAsync(); using var output=File.Create(zip);
     byte[] buffer=new byte[65536]; int n;
     while((n=await input.ReadAsync(buffer))>0) {done+=n;if(done>250L*1024*1024)throw new IOException("配布ファイルが大きすぎます");await output.WriteAsync(buffer.AsMemory(0,n));if(total>0)progress.Value=(int)Math.Min(100,done*100/total);}
    }
    using(var stream=File.OpenRead(zip)) if(!Convert.ToHexString(await SHA256.HashDataAsync(stream)).Equals(hash,StringComparison.OrdinalIgnoreCase))throw new IOException("SHA-256 不一致");
    if(ccx){
     using(var archive=ZipFile.OpenRead(zip)) {var entry=archive.GetEntry("manifest.json")??throw new IOException("CCX manifest missing");using var stream=entry.Open();using var doc=JsonDocument.Parse(stream);if(Read(doc.RootElement,"id")!=Id||Read(doc.RootElement,"version")!=version)throw new IOException("CCX manifest invalid");if(archive.GetEntry("MotionSozaiUpdater.exe")==null)throw new IOException("CCX updater missing");}
     if(MessageBox.Show("Premiere Proを終了してください。Adobe公式インストーラーを管理者権限で起動します。Windowsの確認画面で許可してください。","CCX更新",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
     if(PremiereRunning())throw new IOException("Premiere Proが起動中です");
     status.Text="Adobe公式インストーラーで更新中...";
     var psi=new ProcessStartInfo(Installer()){UseShellExecute=true,Verb="runas",WorkingDirectory=Path.GetDirectoryName(Installer())!};
     psi.ArgumentList.Add("/install");psi.ArgumentList.Add(zip);
     using var process=Process.Start(psi)??throw new IOException("Adobe公式インストーラーを起動できません");
     await process.WaitForExitAsync();
     if(process.ExitCode!=0)throw new IOException("Adobeインストーラー終了コード: "+process.ExitCode);
     bool found=false;
     foreach(string basePath in new[]{Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)}) {
      string external=Path.Combine(basePath,"Adobe","UXP","Plugins","External");
      if(!Directory.Exists(external))continue;
      foreach(string candidate in Directory.GetDirectories(external,Id+"_*"))try{var m=Manifest(candidate);if(Read(m,"id")==Id&&Read(m,"version")==version)found=true;}catch{}
     }
     if(!found)throw new IOException("インストーラーは終了しましたが、更新後のmanifestを確認できません。Adobe側の登録状況を確認してください。");
     progress.Value=100;status.Text="v"+version+" のファイルを確認しました。Premiere Proを起動してください。";return;
    }
    status.Text="更新ファイルを検証中";
    var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase); long expanded=0;
    using(var archive=ZipFile.OpenRead(zip)) foreach(var entry in archive.Entries) {
     string name=entry.FullName.Replace('\\','/');
     const string prefix="Motion_Sozai_Tool/";
     if(!name.StartsWith(prefix,StringComparison.Ordinal))throw new IOException("不正なZIP構造");
     name=name[prefix.Length..];if(name.EndsWith('/')||name.Length==0)continue;
     if(!Regex.IsMatch(name,@"\A(?:src/[A-Za-z0-9_.-]+\.js|tests/[A-Za-z0-9_.-]+\.cjs|index\.html|style\.css|manifest\.json|README\.txt|DEVELOPMENT\.md|UPDATE\.md|PAKO_LICENSE\.txt|MotionSozaiUpdater\.exe)\z")||!names.Add(name))throw new IOException("不正なZIP項目: "+name);
     expanded+=entry.Length;if(expanded>300L*1024*1024)throw new IOException("展開上限超過");
     string target=Path.Combine(stage,name);Directory.CreateDirectory(Path.GetDirectoryName(target)!);entry.ExtractToFile(target);
    }
    var next=Manifest(stage);
    if(Read(next,"id")!=Id||Read(next,"version")!=version||!names.Contains("src/main.js")||!names.Contains("index.html")||!names.Contains("MotionSozaiUpdater.exe"))throw new IOException("配布内容が不正です");
    if(MessageBox.Show("編集を保存し、Premiere Proを終了してください。終了後にOKを押してください。","更新準備",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
    if(PremiereRunning())throw new IOException("Premiere Proが起動中です");
    // The running executable cannot replace itself reliably. Keep it installed;
    // future updater changes require a fresh package until a self-replacement mechanism is implemented.
    names.Remove("MotionSozaiUpdater.exe");
    backup=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MotionSozaiUpdater","Backups",Guid.NewGuid().ToString());
    Directory.CreateDirectory(backup);
    foreach(string name in names) {
     string target=Path.Combine(root,name), saved=Path.Combine(backup,name);
     if(File.Exists(target)){Directory.CreateDirectory(Path.GetDirectoryName(saved)!);File.Copy(target,saved);}
    }
    foreach(string name in names.OrderBy(n=>n.Equals("manifest.json",StringComparison.OrdinalIgnoreCase)?1:0)) {
     string target=Path.Combine(root,name);Directory.CreateDirectory(Path.GetDirectoryName(target)!);changed.Add(name);File.Copy(Path.Combine(stage,name),target,true);
    }
    progress.Value=100;status.Text="更新完了。Premiere Proを再起動してください。";
   } catch(Exception ex) {
    var failed=new List<string>();
    foreach(string name in changed.AsEnumerable().Reverse())try{string target=Path.Combine(root,name), saved=Path.Combine(backup!,name);if(File.Exists(saved))File.Copy(saved,target,true);else File.Delete(target);}catch{failed.Add(name);}
    status.Text="更新に失敗しました";MessageBox.Show(ex.Message+(failed.Count>0?"\n復元失敗: "+string.Join(", ",failed)+"\n"+backup:""),"更新エラー");
   } finally {if(work!=null)try{Directory.Delete(work,true);}catch{}busy=false;start.Enabled=true;}
  }
 }
}
