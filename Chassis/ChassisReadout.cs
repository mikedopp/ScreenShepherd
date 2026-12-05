// Chassis app shell kit: copied into the app by Chassis\tools\install.py. Do not edit this copy: change Chassis, then reinstall.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace Chassis;

/// <summary>What a readout value means, drawn as its colour.</summary>
public enum ChassisReadoutState { Normal, Good, Warn, Bad }

/// <summary>One value an app can show in the taskbar. Widest is the longest text it can take, so the readout's width holds still.</summary>
/// <param name="Key">Names the value ("out").</param>
/// <param name="Label">Drawn before the value ("OUT").</param>
/// <param name="Name">What Settings and the tray menu call it ("Output volume").</param>
public sealed record ChassisReadoutField(string Key, string Label, string Name, string Widest = "100%");

/// <summary>A field's value right now.</summary>
public sealed record ChassisReadoutValue(string Key, string Text, ChassisReadoutState State = ChassisReadoutState.Normal);

public enum ChassisReadoutTheme { Dark, Light, HighContrast }

/// <summary>One label and value to draw.</summary>
public readonly record struct ChassisReadoutCell(string Label, string Text, string Widest, ChassisReadoutState State);

/// <summary>
/// The taskbar readout: a few labelled values docked in the Windows 10 taskbar, just left of the notification area, as
/// HeavyGate's heavybar.py does it (the way TrafficMonitor does). The task-button area is narrowed by the readout's
/// width, the readout sits in the gap as a child of the taskbar, and twice a second it checks Explorer hasn't laid the
/// buttons back over it. Quitting gives the width back. Another readout already there (HeavyGate's, another Chassis app's)
/// keeps its place and this one sits to its left. It runs on its own thread with its own message loop: a child of
/// Explorer's taskbar shares Explorer's input queue, so if this thread stalled, the taskbar would too. Nothing here may
/// wait on the app's UI thread. Windows 11's taskbar and a vertical one can't hold it; Problem then says why.
/// </summary>
public sealed class ChassisReadout : IDisposable
{
    public const string ClassName = "ChassisTaskbarReadout";
    const int TickMs = 500, FontPt = 9;

    // ---------- what the owner hears (raised on the readout's thread: hand them on, don't work in them) ----------

    public Action? Clicked { get; set; }
    public Action? RightClicked { get; set; }
    /// <summary>The mouse wheel over the readout, in notches (up is positive).</summary>
    public Action<int>? Wheel { get; set; }
    /// <summary>Why it isn't in the taskbar, or null once it is.</summary>
    public Action<string?>? Problem { get; set; }
    public Action<string> Log { get; set; } = _ => { };

    sealed record Content(ChassisReadoutCell[] Cells, string Tip, Bitmap? Icon);

    readonly string _title;
    volatile Content _content;
    Thread? _thread;
    uint _threadId;
    readonly ManualResetEventSlim _ready = new();

    // the readout thread's own
    IntPtr _window, _bar, _task, _tray, _tipWindow, _tipText;
    Rectangle _placed;
    ChassisReadoutTheme _theme;
    bool _hovered, _layered = true, _moved, _hidden;
    string? _problem = "";
    Bitmap? _picture;
    int _wheel, _ticks;

    public ChassisReadout(string title, Bitmap? icon = null)
    {
        _title = title;
        _content = new Content(Array.Empty<ChassisReadoutCell>(), title, icon);
    }

    /// <summary>Docks the readout. Safe to call once.</summary>
    public void Start()
    {
        if (_thread != null) return;
        _thread = new Thread(Run) { IsBackground = true, Name = "chassis-readout" };
        _thread.SetApartmentState(ApartmentState.STA);
        _thread.Start();
        _ready.Wait(3000);
    }

    /// <summary>New values to draw and the hover text. The icon, when given, replaces the one in front.</summary>
    public void Set(IEnumerable<ChassisReadoutCell> cells, string tip, Bitmap? icon = null)
    {
        var next = new Content(cells.ToArray(), tip.Length == 0 ? _title : tip, icon ?? _content.Icon);
        var now = _content;
        if (next.Tip == now.Tip && ReferenceEquals(next.Icon, now.Icon) && next.Cells.SequenceEqual(now.Cells)) return;
        _content = next;
        if (_threadId != 0) PostThreadMessageW(_threadId, WM_APP_REFRESH, IntPtr.Zero, IntPtr.Zero);
    }

    /// <summary>Takes the readout out of the taskbar and gives the task buttons their width back.</summary>
    public void Dispose()
    {
        if (_threadId != 0) PostThreadMessageW(_threadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
        _thread?.Join(3000);
        _thread = null;
        _threadId = 0;
    }

    // ---------- where it goes (pure, for the self-test) ----------

    /// <summary>
    /// The readout's left edge: as close to the notification area as it can be without covering a window already there.
    /// </summary>
    public static int Slot(int trayLeft, int width, IReadOnlyList<(int Left, int Right)> ahead)
    {
        int right = trayLeft;
        while (true)
        {
            var hit = ahead.Where(a => a.Left < right && a.Right > right - width).ToList();
            if (hit.Count == 0) return right - width;
            right = hit.Min(a => a.Left);   // strictly lower each round, so this ends
        }
    }

    // ---------- the picture ----------

    static (Color Label, Color Value, Color Good, Color Warn, Color Bad, Color Rule, Color Hover, Color Plate) Colours(ChassisReadoutTheme theme) => theme switch
    {
        ChassisReadoutTheme.Light => (Rgb(78, 84, 94), Rgb(18, 20, 24), Rgb(0, 132, 48), Rgb(178, 102, 0), Rgb(196, 36, 36), Rgb(0, 0, 0), Rgb(0, 0, 0), Rgb(226, 226, 226)),
        ChassisReadoutTheme.HighContrast => (SystemColors.ControlText, SystemColors.ControlText, SystemColors.ControlText, SystemColors.ControlText,
            SystemColors.ControlText, SystemColors.ControlText, SystemColors.ControlText, SystemColors.Control),
        _ => (Rgb(178, 184, 194), Rgb(243, 245, 248), Rgb(64, 214, 102), Rgb(255, 176, 64), Rgb(255, 104, 104), Rgb(255, 255, 255), Rgb(255, 255, 255), Rgb(32, 32, 32)),
    };

    static Color Rgb(int r, int g, int b) => Color.FromArgb(r, g, b);

    /// <summary>
    /// The readout as pixels: premultiplied, see-through except the text (high contrast draws a solid plate), so it sits
    /// on the taskbar's own colour. The width follows the fields' widest values, not the current ones.
    /// </summary>
    public static Bitmap Render(IReadOnlyList<ChassisReadoutCell> cells, Bitmap? icon, int height, int dpi, ChassisReadoutTheme theme, bool hovered = false)
    {
        int S(double n) => Math.Max(1, (int)Math.Round(n * dpi / 96.0));
        float size = FontPt * dpi / 72f;
        using var labelFont = new Font("Segoe UI", size, FontStyle.Regular, GraphicsUnit.Pixel);
        using var valueFont = new Font("Segoe UI Semibold", size, FontStyle.Regular, GraphicsUnit.Pixel);
        using var format = (StringFormat)StringFormat.GenericTypographic.Clone();
        format.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces | StringFormatFlags.NoWrap;

        int pad = S(8), gap = S(6), sep = S(15), iconSize = icon == null ? 0 : S(16);
        var widths = new List<(int Label, int Value)>();
        using (var probe = new Bitmap(1, 1))
        using (var g = Graphics.FromImage(probe))
        {
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            int Wide(string text, Font f) => (int)Math.Ceiling(g.MeasureString(text, f, PointF.Empty, format).Width);
            foreach (var c in cells) widths.Add((Wide(c.Label + " ", labelFont), Math.Max(Wide(c.Widest, valueFont), Wide(c.Text, valueFont))));
        }
        int width = pad * 2 + iconSize + (icon != null && cells.Count > 0 ? gap : 0) + widths.Sum(w => w.Label + w.Value) + sep * Math.Max(0, cells.Count - 1);

        var picture = new Bitmap(Math.Max(width, S(24)), Math.Max(height, 1), PixelFormat.Format32bppPArgb);
        var colours = Colours(theme);
        using (var g = Graphics.FromImage(picture))
        {
            // alpha 1 keeps the whole rectangle clickable; a soft lift while the mouse is over it
            g.Clear(theme == ChassisReadoutTheme.HighContrast ? colours.Plate : Color.FromArgb(hovered ? 30 : 1, colours.Hover));
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            int x = pad;
            if (icon != null)
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(icon, new Rectangle(x, (height - iconSize) / 2, iconSize, iconSize));
                x += iconSize + gap;
            }
            float y = (height - labelFont.GetHeight(g)) / 2f;
            using var rule = new SolidBrush(Color.FromArgb(theme == ChassisReadoutTheme.HighContrast ? 255 : 70, colours.Rule));
            for (int i = 0; i < cells.Count; i++)
            {
                var c = cells[i];
                using var label = new SolidBrush(colours.Label);
                using var value = new SolidBrush(c.State switch
                {
                    ChassisReadoutState.Good => colours.Good,
                    ChassisReadoutState.Warn => colours.Warn,
                    ChassisReadoutState.Bad => colours.Bad,
                    _ => colours.Value,
                });
                g.DrawString(c.Label, labelFont, label, x, y, format);
                x += widths[i].Label;
                g.DrawString(c.Text, valueFont, value, x, y, format);
                x += widths[i].Value;
                if (i == cells.Count - 1) continue;
                g.FillRectangle(rule, x + sep / 2, height * 3 / 10, 1, height - height * 3 / 10 * 2);
                x += sep;
            }
        }
        return picture;
    }

    /// <summary>The colour behind the readout when it has to be drawn solid, and for pictures of it.</summary>
    public static Color PlateOf(ChassisReadoutTheme theme) => Colours(theme).Plate;

    public static ChassisReadoutTheme CurrentTheme()
    {
        if (Forms.SystemInformation.HighContrast) return ChassisReadoutTheme.HighContrast;
        try
        {
            using var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            return k?.GetValue("SystemUsesLightTheme") is int v && v == 1 ? ChassisReadoutTheme.Light : ChassisReadoutTheme.Dark;
        }
        catch { return ChassisReadoutTheme.Dark; }
    }

    // ---------- the readout's thread ----------

    static readonly ConcurrentDictionary<IntPtr, ChassisReadout> Windows = new();
    static readonly WndProc Proc = Dispatch;   // kept alive: Windows holds the pointer
    static readonly object ClassGate = new();
    static bool _registered;

    void Run()
    {
        try
        {
            SetThreadDpiAwarenessContext(new IntPtr(-4));   // per monitor, as Explorer is
            _threadId = GetCurrentThreadId();
            Register();
            var init = new INITCOMMONCONTROLSEX { dwSize = 8, dwICC = 0x8 };
            InitCommonControlsEx(ref init);
            _theme = CurrentTheme();
            PeekMessageW(out _, IntPtr.Zero, 0, 0, 0);   // makes the message queue before anyone posts to it
            _ready.Set();
            var timer = SetTimer(IntPtr.Zero, IntPtr.Zero, TickMs, IntPtr.Zero);
            Tick();
            while (GetMessageW(out var msg, IntPtr.Zero, 0, 0) > 0)
            {
                try
                {
                    if (msg.hwnd == IntPtr.Zero && msg.message == WM_TIMER) Tick();
                    else if (msg.hwnd == IntPtr.Zero && msg.message == WM_APP_REFRESH) { Paint(); UpdateTip(); Tick(); }
                    else { TranslateMessage(ref msg); DispatchMessageW(ref msg); }
                }
                catch (Exception ex) { Log("taskbar readout: " + ex.Message); }   // one bad tick must not end it
            }
            KillTimer(IntPtr.Zero, timer);
        }
        catch (Exception ex) { Log("taskbar readout stopped: " + ex.Message); }
        finally
        {
            _ready.Set();
            try { Undock(); } catch (Exception ex) { Log("taskbar readout not removed cleanly: " + ex.Message); }
        }
    }

    static void Register()
    {
        lock (ClassGate)
        {
            if (_registered) return;
            var wc = new WNDCLASSEXW
            {
                cbSize = Marshal.SizeOf<WNDCLASSEXW>(), lpfnWndProc = Marshal.GetFunctionPointerForDelegate(Proc),
                hInstance = GetModuleHandleW(null), hCursor = LoadCursorW(IntPtr.Zero, new IntPtr(32512)), lpszClassName = ClassName,
            };
            _registered = RegisterClassExW(ref wc) != 0;
        }
    }

    void Say(string? why)
    {
        if (why == _problem) return;
        _problem = why;
        if (why != null) Log("taskbar readout: " + why);
        Problem?.Invoke(why);
    }

    void Tick()
    {
        if (++_ticks % 10 == 0 && CurrentTheme() is var theme && theme != _theme) { _theme = theme; Paint(); }
        if (Environment.OSVersion.Version.Build >= 22000) { Say("Windows 11's taskbar can't hold a readout"); return; }
        var bar = FindWindowW("Shell_TrayWnd", null);
        // Explorer restarted: the window went with the old taskbar
        if (_window != IntPtr.Zero && (!IsWindow(_window) || GetParent(_window) != _bar || bar != _bar)) Forget();
        if (bar == IntPtr.Zero) return;
        if (_window == IntPtr.Zero && !Dock(bar)) return;
        Fit();
    }

    bool Dock(IntPtr bar)
    {
        GetWindowRect(bar, out var r);
        if (r.Bottom - r.Top > r.Right - r.Left) { Say("a vertical taskbar can't hold it"); return false; }
        var task = FindWindowExW(bar, IntPtr.Zero, "ReBarWindow32", null);
        var tray = FindWindowExW(bar, IntPtr.Zero, "TrayNotifyWnd", null);
        if (task == IntPtr.Zero || tray == IntPtr.Zero) { Say("this taskbar has no task-button area to share"); return false; }
        _bar = bar;
        _task = task;
        _tray = tray;
        _layered = true;
        _window = Create(true);
        if (_window == IntPtr.Zero) { _layered = false; _window = Create(false); }
        if (_window == IntPtr.Zero) { Say("Windows refused the window (error " + Marshal.GetLastWin32Error() + ")"); return false; }
        Windows[_window] = this;
        _placed = Rectangle.Empty;
        AddTip();
        return true;
    }

    IntPtr Create(bool layered) => CreateWindowExW((layered ? WS_EX_LAYERED : 0) | WS_EX_NOPARENTNOTIFY, ClassName, _title,
        WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS, 0, 0, 1, 1, _bar, IntPtr.Zero, GetModuleHandleW(null), IntPtr.Zero);

    /// <summary>A window's rectangle in the taskbar's own coordinates.</summary>
    Rectangle In(IntPtr window)
    {
        GetWindowRect(window, out var r);
        MapWindowPoints(IntPtr.Zero, _bar, ref r, 2);
        return Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
    }

    /// <summary>Other programs' readouts in the strip of taskbar between the task buttons and the notification area.</summary>
    List<(IntPtr Window, int Left, int Right, bool Ours)> Neighbours(Rectangle task, Rectangle tray)
    {
        var list = new List<(IntPtr, int, int, bool)>();
        var bar = In(_bar);
        var name = new StringBuilder(128);
        for (var h = GetWindow(_bar, GW_CHILD); h != IntPtr.Zero; h = GetWindow(h, GW_HWNDNEXT))
        {
            if (h == _window || h == _task || h == _tray || !IsWindowVisible(h)) continue;
            GetClassNameW(h, name, name.Capacity);
            string cls = name.ToString();
            if (cls is "Start" or "TrayButton" or "TrayDummySearchControl" or "WorkerW" or "ClockButton") continue;
            var r = In(h);
            // a readout counts even while a widening notification area still overlaps it (it hasn't moved over yet)
            bool inStrip = cls.EndsWith("TaskbarReadout", StringComparison.Ordinal) ? r.Left < tray.Left : r.Right <= tray.Left + 2;
            if (r.Width <= 0 || r.Width > bar.Width / 3 || r.Left < task.Left || !inStrip) continue;
            list.Add((h, r.Left, r.Right, cls == ClassName));
        }
        return list;
    }

    /// <summary>Narrow the task area so it ends where the readouts start, and keep this one there and on top.</summary>
    void Fit()
    {
        if (_picture == null || _picture.Height != In(_task).Height) Paint();
        if (_picture == null) return;
        Rectangle task = In(_task), tray = In(_tray);
        var others = Neighbours(task, tray);
        // between two Chassis readouts, the one nearer the notification area keeps its place (the older window on a tie)
        var ahead = others.Where(o => !o.Ours || _placed.IsEmpty || o.Right > _placed.Right || o.Right == _placed.Right && o.Window.ToInt64() < _window.ToInt64())
            .Select(o => (o.Left, o.Right)).ToList();
        int width = _picture.Width, x = Slot(tray.Left, width, ahead);
        if (x - task.Left < width) { Say("the taskbar has no room for it"); ShowWindow(_window, 0); _hidden = true; return; }
        var want = new Rectangle(x, task.Top, width, task.Height);
        _moved = !_placed.IsEmpty && x > _placed.X;
        int edge = others.Count == 0 ? x : Math.Min(x, others.Min(o => o.Left));
        // Explorer laid the buttons out to the full width again, or this readout moved into a space just freed
        if (task.Right > edge || _moved && task.Right < edge)
            SetWindowPos(_task, IntPtr.Zero, 0, 0, edge - task.Left, task.Height, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
        if (want != _placed || _hidden)
        {
            _placed = want;
            _hidden = false;
            SetWindowPos(_window, IntPtr.Zero, want.X, want.Y, want.Width, want.Height, SWP_NOACTIVATE);
            ShowWindow(_window, 8);   // SW_SHOWNA
            Push();
        }
        Say(null);
    }

    void Paint()
    {
        if (_window == IntPtr.Zero) return;
        var c = _content;
        int height = In(_task).Height;
        if (height <= 0) return;
        var old = _picture;
        _picture = Render(c.Cells, c.Icon, height, (int)Math.Max(96u, GetDpiForWindow(_bar)), _theme, _hovered);
        old?.Dispose();
        if (_placed.IsEmpty) return;
        if (_picture.Width != _placed.Width) Fit();
        else Push();
    }

    /// <summary>Puts the picture on screen: per-pixel alpha when Windows allows it, else painted solid.</summary>
    void Push()
    {
        if (_picture == null || _window == IntPtr.Zero) return;
        if (!_layered) { InvalidateRect(_window, IntPtr.Zero, false); return; }
        int w = _picture.Width, h = _picture.Height;
        var screen = GetDC(IntPtr.Zero);
        var dc = CreateCompatibleDC(screen);
        var info = new BITMAPINFOHEADER { biSize = Marshal.SizeOf<BITMAPINFOHEADER>(), biWidth = w, biHeight = -h, biPlanes = 1, biBitCount = 32 };
        var dib = CreateDIBSection(dc, ref info, 0, out var bits, IntPtr.Zero, 0);
        bool ok = false;
        if (dib != IntPtr.Zero)
        {
            var data = _picture.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            try
            {
                var row = new byte[w * 4];
                for (int y = 0; y < h; y++)
                {
                    Marshal.Copy(data.Scan0 + y * data.Stride, row, 0, row.Length);
                    Marshal.Copy(row, 0, bits + y * row.Length, row.Length);
                }
            }
            finally { _picture.UnlockBits(data); }
            var previous = SelectObject(dc, dib);
            var size = new SIZE { cx = w, cy = h };
            var from = new POINT();
            var blend = new BLENDFUNCTION { SourceConstantAlpha = 255, AlphaFormat = 1 };
            ok = UpdateLayeredWindow(_window, screen, IntPtr.Zero, ref size, dc, ref from, 0, ref blend, 2);
            SelectObject(dc, previous);
            DeleteObject(dib);
        }
        DeleteDC(dc);
        ReleaseDC(IntPtr.Zero, screen);
        if (ok) return;
        _layered = false;
        SetWindowLongPtrW(_window, -20, new IntPtr(GetWindowLongPtrW(_window, -20).ToInt64() & ~(long)WS_EX_LAYERED));
        Log("taskbar readout: per-pixel alpha refused; drawing it solid");
        InvalidateRect(_window, IntPtr.Zero, false);
    }

    void AddTip()
    {
        if (_tipWindow == IntPtr.Zero)
        {
            _tipWindow = CreateWindowExW(0x8 /* topmost */, "tooltips_class32", null, 0x80000000 | 0x1 | 0x2, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, GetModuleHandleW(null), IntPtr.Zero);
            if (_tipWindow != IntPtr.Zero) SendMessageW(_tipWindow, 0x0418, IntPtr.Zero, new IntPtr(480));   // allows several lines
        }
        Tool(0x0432);   // TTM_ADDTOOLW
    }

    void UpdateTip() => Tool(0x0439);   // TTM_UPDATETIPTEXTW

    void Tool(int message)
    {
        if (_tipWindow == IntPtr.Zero || _window == IntPtr.Zero) return;
        var old = _tipText;
        _tipText = Marshal.StringToHGlobalUni(_content.Tip);
        var info = new TOOLINFOW
        {
            // without the last field: comctl32 5.82 refuses the longer struct
            cbSize = Marshal.SizeOf<TOOLINFOW>() - IntPtr.Size,
            uFlags = 0x1 | 0x10,   // TTF_IDISHWND | TTF_SUBCLASS
            hwnd = _window, uId = _window, lpszText = _tipText,
        };
        SendMessageW(_tipWindow, message, IntPtr.Zero, ref info);
        if (old != IntPtr.Zero) Marshal.FreeHGlobal(old);
    }

    /// <summary>The window is already gone (Explorer restarted).</summary>
    void Forget()
    {
        if (_window != IntPtr.Zero) { Windows.TryRemove(_window, out _); if (IsWindow(_window)) DestroyWindow(_window); }
        _window = IntPtr.Zero;
        if (_tipWindow != IntPtr.Zero) DestroyWindow(_tipWindow);
        _tipWindow = IntPtr.Zero;
        _placed = Rectangle.Empty;
        _hovered = false;
        _hidden = false;
    }

    /// <summary>Gives the task area its width back (up to any readout still there) and removes the window.</summary>
    void Undock()
    {
        if (_window != IntPtr.Zero && IsWindow(_task) && IsWindow(_bar) && IsWindow(_tray) && !_placed.IsEmpty)
        {
            Rectangle task = In(_task), tray = In(_tray);
            var others = Neighbours(task, tray);
            int right = others.Count == 0 ? tray.Left : others.Min(o => o.Left);
            SetWindowPos(_task, IntPtr.Zero, 0, 0, right - task.Left, task.Height, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
        }
        Forget();
        _picture?.Dispose();
        _picture = null;
        if (_tipText != IntPtr.Zero) Marshal.FreeHGlobal(_tipText);
        _tipText = IntPtr.Zero;
    }

    static IntPtr Dispatch(IntPtr hwnd, int msg, IntPtr wp, IntPtr lp)
    {
        try
        {
            if (Windows.TryGetValue(hwnd, out var self) && self.Handle(hwnd, msg, wp) is IntPtr answer) return answer;
        }
        catch (Exception ex) { ChassisLog.Write($"taskbar readout message 0x{msg:X}: {ex.Message}"); }
        return DefWindowProcW(hwnd, msg, wp, lp);
    }

    IntPtr? Handle(IntPtr hwnd, int msg, IntPtr wp)
    {
        switch (msg)
        {
            case 0x0021: return new IntPtr(3);   // WM_MOUSEACTIVATE: a click mustn't take focus from the pop-up
            case 0x0200:   // WM_MOUSEMOVE
                if (_hovered) return IntPtr.Zero;
                _hovered = true;
                var track = new TRACKMOUSEEVENT { cbSize = Marshal.SizeOf<TRACKMOUSEEVENT>(), dwFlags = 0x2, hwndTrack = hwnd };
                TrackMouseEvent(ref track);
                Paint();
                return IntPtr.Zero;
            case 0x02A3: _hovered = false; Paint(); return IntPtr.Zero;   // WM_MOUSELEAVE
            case 0x0202: Clicked?.Invoke(); return IntPtr.Zero;
            case 0x0205: RightClicked?.Invoke(); return IntPtr.Zero;
            case 0x020A:   // WM_MOUSEWHEEL: touchpads send small steps, so gather a whole notch
                _wheel += (short)((wp.ToInt64() >> 16) & 0xFFFF);
                int notches = _wheel / 120;
                _wheel -= notches * 120;
                if (notches != 0) Wheel?.Invoke(notches);
                return IntPtr.Zero;
            case 0x0014: return new IntPtr(1);   // WM_ERASEBKGND
            case 0x000F when !_layered:
                var dc = BeginPaint(hwnd, out var ps);
                if (_picture != null)
                {
                    using var g = Graphics.FromHdc(dc);
                    g.Clear(PlateOf(_theme));
                    g.DrawImageUnscaled(_picture, 0, 0);
                }
                EndPaint(hwnd, ref ps);
                return IntPtr.Zero;
            default: return null;
        }
    }

    // ---------- Win32 ----------

    const int WM_QUIT = 0x0012, WM_TIMER = 0x0113, WM_APP_REFRESH = 0x8000 + 20;
    const int WS_CHILD = 0x40000000, WS_VISIBLE = 0x10000000, WS_CLIPSIBLINGS = 0x04000000, WS_EX_LAYERED = 0x80000, WS_EX_NOPARENTNOTIFY = 0x4;
    const int SWP_NOMOVE = 0x2, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, GW_HWNDNEXT = 2, GW_CHILD = 5;

    delegate IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wp, IntPtr lp);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WNDCLASSEXW
    {
        public int cbSize, style;
        public IntPtr lpfnWndProc;
        public int cbClsExtra, cbWndExtra;
        public IntPtr hInstance, hIcon, hCursor, hbrBackground;
        public string? lpszMenuName;
        public string lpszClassName;
        public IntPtr hIconSm;
    }

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public int message; public IntPtr wParam, lParam; public int time; public POINT pt; }
    [StructLayout(LayoutKind.Sequential)] struct BLENDFUNCTION { public byte BlendOp, BlendFlags, SourceConstantAlpha, AlphaFormat; }
    [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER { public int biSize, biWidth, biHeight; public short biPlanes, biBitCount; public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant; }
    [StructLayout(LayoutKind.Sequential)] struct TRACKMOUSEEVENT { public int cbSize, dwFlags; public IntPtr hwndTrack; public int dwHoverTime; }
    [StructLayout(LayoutKind.Sequential)] struct INITCOMMONCONTROLSEX { public int dwSize, dwICC; }
    [StructLayout(LayoutKind.Sequential)] struct TOOLINFOW { public int cbSize, uFlags; public IntPtr hwnd, uId; public RECT rect; public IntPtr hinst, lpszText, lParam, lpReserved; }
    [StructLayout(LayoutKind.Sequential)] struct PAINTSTRUCT { public IntPtr hdc; public int fErase; public RECT rcPaint; public int fRestore, fIncUpdate; [MarshalAs(UnmanagedType.ByValArray, SizeConst = 32)] public byte[] rgbReserved; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassExW(ref WNDCLASSEXW wc);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateWindowExW(int ex, string cls, string? title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param);
    static IntPtr CreateWindowExW(int ex, string cls, string? title, int style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr param) =>
        CreateWindowExW(ex, cls, title, unchecked((uint)style), x, y, w, h, parent, menu, instance, param);
    [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, int which);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder name, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowW(string cls, string? title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string? title);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern int MapWindowPoints(IntPtr from, IntPtr to, ref RECT r, int points);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int height, int flags);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, int ms, IntPtr proc);
    [DllImport("user32.dll")] static extern bool KillTimer(IntPtr h, IntPtr id);
    [DllImport("user32.dll")] static extern int GetMessageW(out MSG msg, IntPtr h, int min, int max);
    [DllImport("user32.dll")] static extern bool PeekMessageW(out MSG msg, IntPtr h, int min, int max, int remove);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG msg);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessageW(ref MSG msg);
    [DllImport("user32.dll")] static extern bool PostThreadMessageW(uint thread, int msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProcW(IntPtr h, int msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")] static extern IntPtr SendMessageW(IntPtr h, int msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")] static extern IntPtr SendMessageW(IntPtr h, int msg, IntPtr wp, ref TOOLINFOW info);
    [DllImport("user32.dll")] static extern IntPtr LoadCursorW(IntPtr instance, IntPtr name);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr screen, IntPtr to, ref SIZE size, IntPtr from, ref POINT at, int key, ref BLENDFUNCTION blend, int flags);
    [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref TRACKMOUSEEVENT track);
    [DllImport("user32.dll")] static extern bool InvalidateRect(IntPtr h, IntPtr rect, bool erase);
    [DllImport("user32.dll")] static extern IntPtr BeginPaint(IntPtr h, out PAINTSTRUCT ps);
    [DllImport("user32.dll")] static extern bool EndPaint(IntPtr h, ref PAINTSTRUCT ps);
    [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtrW(IntPtr h, int index);
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtrW(IntPtr h, int index, IntPtr value);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BITMAPINFOHEADER info, int usage, out IntPtr bits, IntPtr section, int offset);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandleW(string? name);
    [DllImport("comctl32.dll")] static extern bool InitCommonControlsEx(ref INITCOMMONCONTROLSEX init);
}
