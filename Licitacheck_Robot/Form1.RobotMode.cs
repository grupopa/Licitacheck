using System.Windows.Forms;

namespace Licitacheck_Robot;

public partial class Form1
{
    private void InitializeRobotMode()
    {
        Text = "Licitacheck Robot - Lances";

        if (tabControlMain.TabPages.Contains(tabPageRadar))
        {
            tabControlMain.TabPages.Remove(tabPageRadar);
        }

        tabPageMenuPrata.Text = "Robot de Portais";
        tabPageDisputa.Text = "Mesa de Lances";
    }
}
