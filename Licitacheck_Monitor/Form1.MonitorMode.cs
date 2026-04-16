using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private void InitializeMonitorMode()
    {
        Text = "Licitacheck Monitor - Radar";

        if (tabControlMain.TabPages.Contains(tabPageSaas))
        {
            tabControlMain.TabPages.Remove(tabPageSaas);
        }

        if (tabControlMain.TabPages.Contains(tabPageDisputa))
        {
            tabControlMain.TabPages.Remove(tabPageDisputa);
        }

        tabPageMenuPrata.Text = "Monitor de Portais";
        tabPageRadar.Text = "Radar Global";
        tabControlMain.SelectedTab = tabPageRadar;
    }
}
