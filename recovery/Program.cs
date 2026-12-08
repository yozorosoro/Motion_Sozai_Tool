using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Windows.Forms;

internal static class Program {
 const string Id="com.yosora.motionsozai";
 const string Base="https://github.com/yozorosoro/Motion_Sozai_Tool/releases/download/v0.10.1/";
 const string Hash="24614f9fa0b01fed787d41bee5b9ab35c7f092e1890e4d923cdf4d6e631bbbd9";
 [STAThread] static void Main(){ApplicationConfiguration.Initialize();Application.Run(new Installer());}
 sealed class Installer:Form {
  readonly Label status=new(){Dock=DockStyle.Top,Height=95,Text="v0.9.7 などの旧版を v0.10.1 CCX で上書きします。素材・設定は削除しません。"};
  readonly Button button=new(){Dock=DockStyle.Bottom,Height=44,Text="管理者権限で上書きインストール"};
  bool busy;
  public Installer(){Text="Motion Sozai CCX Recovery";Width=510;Height=205;StartPosition=FormStartPosition.CenterScreen;Controls.Add(status);Controls.Add(button);button.Click+=async (_,_)=>await Run();FormClosing+=(_,e)=>{if(busy)e.Cancel=true;};}
  static bool Running()=>Process.GetProcesses().Any(p=>p.ProcessName.StartsWith("Adobe Premiere Pro",StringComparison.OrdinalIgnoreCase));
  async Task Run(){
   if(Running()){MessageBox.Show("Premiere Proを終了してください。");return;}
   if(MessageBox.Show("Creative Cloudのインストール処理を終了し、v0.10.1を上書きしますか？ Windowsの管理者権限確認が表示されます。","確認",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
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
    status.Text="v0.10.1のファイルを確認しました。Premiereを起動して表示を確認してください。";
   }catch(Exception e){status.Text="インストール失敗";MessageBox.Show(e.Message,"エラー");}
   finally{if(dir!=null)try{Directory.Delete(dir,true);}catch{}busy=false;button.Enabled=true;}
  }
 }
}
