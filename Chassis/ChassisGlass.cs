// Chassis app shell kit: copied into the app by Chassis\tools\install.py. Do not edit this copy: change Chassis, then reinstall.
using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;

namespace Chassis;

/// <summary>
/// Real desktop blur behind a borderless window, and its rounded shape (the recipe measured and proven in
/// earlier apps): a non-layered window (WebView2 can't draw in a layered one), a clear composition background, the frame
/// extended over the client area, then the accent policy. ChassisOptions.DesktopGlass uses it for the app's window; an app
/// with more windows of its own calls Apply and Round itself.
/// </summary>
public static class ChassisGlass
{
    public const int Radius = 14;

    /// <summary>Turns the blur on or off. True when it is on and Windows took it.</summary>
    public static bool Apply(Window window, bool on)
    {
        if (PresentationSource.FromVisual(window) is not HwndSource source) return false;
        source.CompositionTarget.BackgroundColor = Colors.Transparent;
        try
        {
            var m = new Margins { Left = -1, Right = -1, Top = -1, Bottom = -1 };
            DwmExtendFrameIntoClientArea(source.Handle, ref m);
            // Windows 10: plain blur (acrylic lags while dragged); Windows 11 22H2+: acrylic
            int state = !on ? 0 : Environment.OSVersion.Version.Build >= 22621 ? 4 : 3;
            var p = new AccentPolicy { State = state, Gradient = state == 4 ? 0x01000000u : 0u };
            int size = Marshal.SizeOf<AccentPolicy>();
            IntPtr mem = Marshal.AllocHGlobal(size);
            try
            {
                Marshal.StructureToPtr(p, mem, false);
                var d = new WinCompAttrData { Attribute = 19, Data = mem, Size = size };
                return SetWindowCompositionAttribute(source.Handle, ref d) != 0 && on;
            }
            finally { Marshal.FreeHGlobal(mem); }
        }
        catch (Exception ex) { ChassisLog.Write("desktop glass: " + ex.Message); return false; }
    }

    /// <summary>The blur is a plain rectangle, so the window itself is cut to the rounded shape.</summary>
    public static void Round(Window window)
    {
        if (PresentationSource.FromVisual(window) is not HwndSource source || window.ActualWidth < 1) return;
        double sx = source.CompositionTarget.TransformToDevice.M11, sy = source.CompositionTarget.TransformToDevice.M22;
        double width = double.IsNaN(window.Width) ? window.ActualWidth : window.Width, height = double.IsNaN(window.Height) ? window.ActualHeight : window.Height;
        int w = (int)Math.Ceiling(width * sx), h = (int)Math.Ceiling(height * sy), r = (int)Math.Round(Radius * sx);
        SetWindowRgn(source.Handle, CreateRoundRectRgn(0, 0, w + 1, h + 1, r * 2, r * 2), true);   // Windows owns the region from here
    }

    /// <summary>Back to a plain rectangle (a maximised window).</summary>
    public static void Square(Window window)
    {
        if (PresentationSource.FromVisual(window) is HwndSource source) SetWindowRgn(source.Handle, IntPtr.Zero, true);
    }

    /// <summary>
    /// A borderless window maximises over the taskbar. Answers WM_GETMINMAXINFO with the work area of the screen the
    /// window is on, so maximise stops where a framed window would.
    /// </summary>
    public static void LimitMaximise(IntPtr hwnd, IntPtr lParam, Window window)
    {
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        if (!GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref info)) return;
        var m = Marshal.PtrToStructure<MinMaxInfo>(lParam);
        m.MaxPosition = new Pt { X = info.Work.Left - info.Monitor.Left, Y = info.Work.Top - info.Monitor.Top };
        m.MaxSize = new Pt { X = info.Work.Right - info.Work.Left, Y = info.Work.Bottom - info.Work.Top };
        if (PresentationSource.FromVisual(window) is HwndSource source)
        {
            // answering the message takes over WPF's own minimum size too
            m.MinTrackSize = new Pt
            {
                X = (int)(window.MinWidth * source.CompositionTarget.TransformToDevice.M11),
                Y = (int)(window.MinHeight * source.CompositionTarget.TransformToDevice.M22),
            };
        }
        Marshal.StructureToPtr(m, lParam, false);
    }

    [StructLayout(LayoutKind.Sequential)] struct Pt { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct MinMaxInfo { public Pt Reserved, MaxSize, MaxPosition, MinTrackSize, MaxTrackSize; }
    [StructLayout(LayoutKind.Sequential)] struct MonitorInfo { public int Size; public Box Monitor, Work; public uint Flags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);

    [StructLayout(LayoutKind.Sequential)] struct Margins { public int Left, Right, Top, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct AccentPolicy { public int State, Flags; public uint Gradient; public int Anim; }
    [StructLayout(LayoutKind.Sequential)] struct WinCompAttrData { public int Attribute; public IntPtr Data; public int Size; }
    [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref Margins m);
    [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WinCompAttrData data);
    [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr hwnd, IntPtr rgn, bool redraw);
}
