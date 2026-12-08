using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Windows.Forms;

internal static class Program {
 const string Id="com.yosora.motionsozai";
 const string Base="https://github.com/yozorosoro/Motion_Sozai_Tool/releases/download/v0.10.1/";
 const string Hash="24614f9fa0b01fed787d41bee5b9ab35c7f092e1890e4d923cdf4d6e631bbbd9";
 [STAThread] static void Main(){ApplicationConfiguration.Initialize();Application.Run(new Installer());}
 sealed class Installer:Form {
  readonly Label status=new(){Dock=DockStyle.Top,Height=95,Text="v0.9.7 などの旧版を v0.10.1 CCX で上書きします。旧版の登録と本体をバックアップして退避します。"};
  readonly Button button=new(){Dock=DockStyle.Bottom,Height=44,Text="管理者権限で上書きインストール"};
  bool busy;
  public Installer(){Text="Motion Sozai CCX Recovery";Width=510;Height=205;StartPosition=FormStartPosition.CenterScreen;Controls.Add(status);Controls.Add(button);button.Click+=async (_,_)=>await Run();FormClosing+=(_,e)=>{if(busy)e.Cancel=true;};}
  static bool Running()=>Process.GetProcesses().Any(p=>p.ProcessName.StartsWith("Adobe Premiere Pro",StringComparison.OrdinalIgnoreCase));
  async Task Run(){
   if(Running()){MessageBox.Show("Premiere Proを終了してください。");return;}
   if(MessageBox.Show("PremiereとCreative Cloudを終了したことを確認してください。v0.10.1をインストール後、競合するユーザー側の旧版だけをバックアップして退避します。","確認",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
   busy=true;button.Enabled=false;string? dir=null;
   try{
    string installer=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),"Adobe","Adobe Desktop Common","RemoteComponents","UPI","UnifiedPluginInstallerAgent","UnifiedPluginInstallerAgent.exe");
    if(!File.Exists(installer))throw new IOException("Adobe公式インストーラーが見つかりません。");
    dir=Path.Combine(Path.GetTempPath(),"MotionSozaiRecovery-"+Guid.NewGuid());Directory.CreateDirectory(dir);
    string ccx=Path.Combine(dir,"Motion_Sozai_Tool_v0.10.1.ccx");
    status.Text="CCXをダウンロード・検証中...";
    using var http=new HttpClient{Timeout=TimeSpan.FromMinutes(5)};
    using(var response=await http.GetAsync(Base+"Motion_Sozai_Tool_v0.10.1.ccx",HttpCompletionOption.ResponseHeadersRead)){response.EnsureSuccessStatusCode();using var input=await response.Content.ReadAsStreamAsync();using var output=File.Create(ccx);byte[] buf=new byte[65536];long total=0;int n;while((n=await input.ReadAsync(buf))>0){total+=n;if(total>250L*1024*1024)throw new IOException("容量上限超過");await output.WriteAsync(buf.AsMemory(0,n));}}
    using(var s=File.OpenRead(ccx))if(!Convert.ToHexString(await SHA256.HashDataAsync(s)).Equals(Hash,StringComparison.OrdinalIgnoreCase))throw new IOException("SHA-256不一致");
    using(var z=ZipFile.OpenRead(ccx)){using var s=z.GetEntry("manifest.json")!.Open();using var doc=JsonDocument.Parse(s);if(doc.RootElement.GetProperty("id").GetString()!=Id||doc.RootElement.GetProperty("version").GetString()!="0.10.1")throw new IOException("CCX manifest不一致");}
    if(Running())throw new IOException("Premiere Proを終了してください。");
    status.Text="Adobe公式インストーラーを実行中...";
    var psi=new ProcessStartInfo(installer){UseShellExecute=true,Verb="runas",WorkingDirectory=Path.GetDirectoryName(installer)!};psi.ArgumentList.Add("/install");psi.ArgumentList.Add(ccx);
    using var proc=Process.Start(psi)??throw new IOException("起動失敗");await proc.WaitForExitAsync();if(proc.ExitCode!=0)throw new IOException("Adobe終了コード: "+proc.ExitCode);
    var found=false;foreach(var b in new[]{Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)}){var p=Path.Combine(b,"Adobe","UXP","Plugins","External",Id+"_0.10.1","manifest.json");if(File.Exists(p)){using var d=JsonDocument.Parse(File.ReadAllText(p));if(d.RootElement.GetProperty("id").GetString()==Id&&d.RootElement.GetProperty("version").GetString()=="0.10.1")found=true;}}
    if(!found)throw new IOException("更新後のファイルを確認できません。Adobe登録状況を確認してください。");
    string globalBase=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),"Adobe","UXP");
    string userBase=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Adobe","UXP");
    string globalReg=Path.Combine(globalBase,"PluginsInfo","v1","premierepro.json");
    string userReg=Path.Combine(userBase,"PluginsInfo","v1","premierepro.json");
    if(!File.Exists(globalReg))throw new IOException("システム側の登録情報を確認できません。旧版は変更しません。");
    var global=JsonNode.Parse(File.ReadAllText(globalReg))?["plugins"] as JsonArray??throw new IOException("システム登録形式不正");
    var matches=global.Where(n=>n?["pluginId"]?.GetValue<string>()==Id).ToList();
    if(matches.Count!=1||matches[0]?["versionString"]?.GetValue<string>()!="0.10.1"||matches[0]?["status"]?.GetValue<string>()!="enabled"||matches[0]?["path"]?.GetValue<string>()!="$localPlugins\\External\\"+Id+"_0.10.1"||!File.Exists(Path.Combine(globalBase,"Plugins","External",Id+"_0.10.1","manifest.json")))throw new IOException("最新版のシステム登録を確認できません。旧版は変更しません。");
    if(Running())throw new IOException("Premiereが起動中です。旧版は変更しません。");
    string backup=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MotionSozaiRecovery","Backups",Guid.NewGuid().ToString());
    if(File.Exists(userReg)){
     string original=File.ReadAllText(userReg);var doc=JsonNode.Parse(original)??throw new IOException("ユーザー登録形式不正");var plugins=doc["plugins"] as JsonArray??throw new IOException("ユーザー登録形式不正");
     var old=plugins.Where(n=>n?["pluginId"]?.GetValue<string>()==Id).ToList();
     var paths=new List<string>();
     foreach(var entry in old){
      string v=entry?["versionString"]?.GetValue<string>()??"";
      if(!Version.TryParse(v,out var parsed)||parsed>=new Version(0,10,1))throw new IOException("ユーザー側に同等以上の版があります。自動退避を中止します。");
      string leaf=Id+"_"+v;
      if(entry?["path"]?.GetValue<string>()!="$localPlugins\\External\\"+leaf)throw new IOException("旧版の登録パスが想定外です。");
      string folder=Path.Combine(userBase,"Plugins","External",leaf);
      if(Directory.Exists(folder)){
       if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)throw new IOException("リンクされたフォルダは退避しません。");
       using var manifest=JsonDocument.Parse(File.ReadAllText(Path.Combine(folder,"manifest.json")));
       if(manifest.RootElement.GetProperty("id").GetString()!=Id)throw new IOException("旧版ID不一致");
       if(!paths.Contains(folder))paths.Add(folder);
      }
     }
     if(old.Count>0){
      Directory.CreateDirectory(backup);File.Copy(userReg,Path.Combine(backup,"premierepro.json"));
      var moved=new List<(string Source,string Dest)>();string tmp=userReg+".motion-recovery-"+Guid.NewGuid();
      try{
       foreach(var folder in paths){string dest=Path.Combine(backup,Path.GetFileName(folder));Directory.Move(folder,dest);moved.Add((folder,dest));}
       foreach(var entry in old)plugins.Remove(entry);
       if(File.ReadAllText(userReg)!=original)throw new IOException("Adobe登録が処理中に変更されました。");
       File.WriteAllText(tmp,doc.ToJsonString());File.Replace(tmp,userReg,null);
      }catch{
       foreach(var pair in moved.AsEnumerable().Reverse())try{Directory.Move(pair.Dest,pair.Source);}catch{}
       throw new IOException("旧版の退避に失敗しました。バックアップ: "+backup);
      }finally{if(File.Exists(tmp))File.Delete(tmp);}
      status.Text="旧版の競合を解消しました。Premiereを起動してください。";
      MessageBox.Show("旧版を退避しました。バックアップ先:\\n"+backup,"完了");
     }else status.Text="最新版の登録を確認しました。Premiereを起動してください。";
    }else status.Text="最新版の登録を確認しました。Premiereを起動してください。";
   }catch(Exception e){status.Text="インストール失敗";MessageBox.Show(e.Message,"エラー");}
   finally{if(dir!=null)try{Directory.Delete(dir,true);}catch{}busy=false;button.Enabled=true;}
  }
 }
}
