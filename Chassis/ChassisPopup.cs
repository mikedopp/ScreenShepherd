// Chassis app shell kit: copied into the app by Chassis\tools\install.py. Do not edit this copy: change Chassis, then reinstall.
using System;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;

namespace Chassis;

/// <summary>
/// The tray pop-up (ChassisOptions.Popup) works like this: a click on the tray icon opens it above the clock and closes
/// it again; Esc or a click elsewhere closes it unless pinned; dragging it by the page's data-chassis-drag part moves it and
/// the place is remembered; the window is as tall as the page's data-chassis-size parts; it never shows on the taskbar.
/// Closed, the page's browser processes are asked to give memory back. A snapshot run is an ordinary window, so it draws
/// the page at the asked size.
/// </summary>
public abstract partial class ChassisWindow
{
    const int WM_EXITSIZEMOVE = 0x0232;
    bool _panelOpen;
    double _wanted;
    long _hiddenAt;
    System.Windows.Point? _anchor;   // bottom-right corner the pop-up grows from; null = above the clock

    bool IsPopup => Options.Popup && !IsSnapshot;
    static string PlaceFile => Path.Combine(ChassisPaths.Folder, "place.json");

    /// <summary>True while the pop-up is pinned open (the pin button, or Settings > Keep open).</summary>
    protected bool Pinned => Settings.Get("pinned", false);

    /// <summary>
    /// The pop-up was opened or closed (not called during a snapshot run or while exiting). Stop timers and live readings
    /// nobody can see when it closes. A hidden start calls it once with false.
    /// </summary>
    protected virtual void OnPopupShown(bool shown) { }

    void MakePopup()
    {
        ShowInTaskbar = false;
        Topmost = true;
        _wanted = Height;
        _anchor = LoadAnchor();
        if (!_hidePending) { WindowStartupLocation = WindowStartupLocation.Manual; Place(); }
        SourceInitialized += (_, _) => HwndSource.FromHwnd(new WindowInteropHelper(this).Handle)?.AddHook((IntPtr _, int msg, IntPtr _, IntPtr _, ref bool _) =>
        {
            if (msg == WM_EXITSIZEMOVE) { _anchor = new System.Windows.Point(Left + Width, Top + Height); SaveAnchor(); }
            return IntPtr.Zero;
        });
        Loaded += (_, _) => Place();
        IsVisibleChanged += (_, _) => PopupShownOrHidden();
        // clicking the tray icon deactivates the pop-up before the click arrives: remember when, so it isn't reopened
        Deactivated += (_, _) => { if (!Pinned && !_hidePending && !_exiting && IsVisible) { _hiddenAt = Environment.TickCount64; Hide(); } };
    }

    /// <summary>Opens the pop-up, or closes it when it is open (what a click on the tray icon does).</summary>
    protected void TogglePopup()
    {
        if (IsVisible) { Hide(); return; }
        if (Environment.TickCount64 - _hiddenAt < 300) return;   // this click is what just closed it
        RestoreFromTray();
    }

    void PopupShownOrHidden()
    {
        if (_hidePending || _exiting) return;
        Rest(!IsVisible);
        try { OnPopupShown(IsVisible); } catch (Exception ex) { ChassisLog.Write("pop-up hook failed: " + ex.Message); }
        if (!IsVisible) return;
        Place();
        Dispatcher.BeginInvoke(() => { ChassisGlass.Round(this); _web.Focus(); });
    }

    void Rest(bool resting)
    {
        try
        {
            if (_web.CoreWebView2 is { } core)
                core.MemoryUsageTargetLevel = resting ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
        }
        catch (Exception ex) { ChassisLog.Write("memory level not set: " + ex.Message); }
    }

    /// <summary>
    /// Where a pop-up goes: its bottom-right corner on the anchor (null: above the clock), kept on screen, as tall as
    /// the page wants but no taller than the work area. With the version pop-out open it is at least 600 tall.
    /// </summary>
    public static System.Windows.Rect PopupBounds(double wanted, bool panelOpen, double width, double minHeight,
        System.Windows.Rect workArea, System.Windows.Rect screens, System.Windows.Point? anchor)
    {
        double height = Math.Round(Math.Clamp(panelOpen ? Math.Max(wanted, 600) : wanted, minHeight, Math.Max(minHeight, workArea.Height - 24)));
        var at = anchor ?? new System.Windows.Point(workArea.Right - 12, workArea.Bottom - 12);
        double right = Math.Clamp(at.X, screens.Left + width, Math.Max(screens.Left + width, screens.Right));
        double bottom = Math.Clamp(at.Y, screens.Top + height, Math.Max(screens.Top + height, screens.Bottom));
        return new System.Windows.Rect(right - width, bottom - height, width, height);
    }

    void Place()
    {
        if (!IsPopup || _hidePending) return;
        var screens = new System.Windows.Rect(SystemParameters.VirtualScreenLeft, SystemParameters.VirtualScreenTop,
            SystemParameters.VirtualScreenWidth, SystemParameters.VirtualScreenHeight);
        var r = PopupBounds(_wanted, _panelOpen, Width, MinHeight, SystemParameters.WorkArea, screens, _anchor);
        Height = r.Height;
        Left = r.Left;
        Top = r.Top;
        ChassisGlass.Round(this);
        SyncWeb();
    }

    /// <summary>
    /// The web view's own window can miss a size change made while the pop-up is coming up, leaving part of it empty
    /// blur. Once things have settled, change its layout by a pixel and back so it takes the real size.
    /// </summary>
    void SyncWeb() => Dispatcher.BeginInvoke(() =>
    {
        if (!IsVisible) return;
        _web.Margin = new Thickness(0, 0, 0, 1);
        UpdateLayout();
        _web.Margin = new Thickness(0);
        UpdateLayout();
    }, DispatcherPriority.ContextIdle);

    /// <summary>The page measured its data-chassis-size parts (chassis.js sends it).</summary>
    void PopupSize(JsonElement m)
    {
        if (!m.TryGetProperty("h", out var h) || h.ValueKind != JsonValueKind.Number) return;
        _wanted = h.GetDouble();
        _panelOpen = m.TryGetProperty("panel", out var p) && p.ValueKind == JsonValueKind.True;
        Place();
    }

    void ResetPlace()
    {
        _anchor = null;
        SaveAnchor();
        Place();
    }

    static System.Windows.Point? LoadAnchor()
    {
        try
        {
            if (!File.Exists(PlaceFile)) return null;
            using var doc = JsonDocument.Parse(File.ReadAllText(PlaceFile));
            return new System.Windows.Point(doc.RootElement.GetProperty("right").GetDouble(), doc.RootElement.GetProperty("bottom").GetDouble());
        }
        catch (Exception ex) { ChassisLog.Write("saved position unreadable: " + ex.Message); return null; }
    }

    void SaveAnchor()
    {
        try
        {
            if (_anchor is not System.Windows.Point p) { File.Delete(PlaceFile); return; }
            Directory.CreateDirectory(ChassisPaths.Folder);
            File.WriteAllText(PlaceFile, JsonSerializer.Serialize(new { right = p.X, bottom = p.Y }));
        }
        catch (Exception ex) { ChassisLog.Write("position not saved: " + ex.Message); }
    }
}
