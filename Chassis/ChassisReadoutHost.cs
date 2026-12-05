// Chassis app shell kit: copied into the app by Chassis\tools\install.py. Do not edit this copy: change Chassis, then reinstall.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using Forms = System.Windows.Forms;

namespace Chassis;

/// <summary>
/// The window's side of the taskbar readout (ChassisOptions.Readout). It is off until the user switches it on, in Settings
/// or the tray menu. A click on it opens the app (a pop-up opens or closes), a right click shows the tray menu, and the
/// wheel goes to OnReadoutWheel. Which values it shows is the user's choice too.
/// </summary>
public abstract partial class ChassisWindow
{
    ChassisReadout? _readout;
    ChassisReadoutValue[] _readoutValues = Array.Empty<ChassisReadoutValue>();
    string _readoutTip = "";
    string? _readoutProblem;
    Forms.ContextMenuStrip? _menu;
    System.Drawing.Bitmap? _readoutIcon;

    bool HasReadout => Options.Readout.Count > 0 && !IsSnapshot;

    /// <summary>True while the user has the readout switched on.</summary>
    protected bool ReadoutOn => HasReadout && Settings.Get("readout", false);

    /// <summary>The readout was switched on or off (also once at start when it is on). Start or stop reading its values.</summary>
    protected virtual void OnReadoutShown(bool shown) { }

    /// <summary>The mouse wheel turned over the readout, in notches (up is positive).</summary>
    protected virtual void OnReadoutWheel(int notches) { }

    /// <summary>The values to show and the hover text. Cheap to call often: nothing is redrawn unless something changed.</summary>
    protected void SetReadout(IEnumerable<ChassisReadoutValue> values, string tip)
    {
        _readoutValues = values.ToArray();
        _readoutTip = tip;
        PushReadout();
    }

    string[] ReadoutOff() => Settings.Get("readoutOff", Array.Empty<string>());

    /// <summary>The fields the user wants, with their current values.</summary>
    public static List<ChassisReadoutCell> ReadoutCells(IReadOnlyList<ChassisReadoutField> fields, IReadOnlyList<ChassisReadoutValue> values, IReadOnlyCollection<string> off) =>
        fields.Where(f => !off.Contains(f.Key)).Select(f =>
        {
            var v = values.FirstOrDefault(x => x.Key == f.Key);
            return new ChassisReadoutCell(f.Label, v?.Text ?? "–", f.Widest, v?.State ?? ChassisReadoutState.Normal);
        }).ToList();

    void PushReadout() => _readout?.Set(ReadoutCells(Options.Readout, _readoutValues, ReadoutOff()), _readoutTip, _readoutIcon);

    /// <summary>Makes the readout match the settings.</summary>
    void ApplyReadout()
    {
        if (!HasReadout || _exiting) return;
        if (ReadoutOn && _readout == null)
        {
            var readout = new ChassisReadout(Options.AppName, _readoutIcon)
            {
                Log = ChassisLog.Write,
                Clicked = () => Dispatcher.BeginInvoke(ReadoutClicked),
                RightClicked = () => Dispatcher.BeginInvoke(ShowMenuAtPointer),
                Wheel = n => Dispatcher.BeginInvoke(() => { try { OnReadoutWheel(n); } catch (Exception ex) { ChassisLog.Write("readout wheel failed: " + ex.Message); } }),
                Problem = why => Dispatcher.BeginInvoke(() => { _readoutProblem = why; Post(new { type = "chassis.readout", problem = why ?? "" }); }),
            };
            _readout = readout;
            PushReadout();
            readout.Start();
            ChassisLog.Write("taskbar readout on");
            ReadoutShown(true);
        }
        else if (!ReadoutOn && _readout != null)
        {
            StopReadout();
            ChassisLog.Write("taskbar readout off");
            _readoutProblem = null;
            Post(new { type = "chassis.readout", problem = "" });
            ReadoutShown(false);
        }
        else PushReadout();
    }

    void ReadoutShown(bool shown)
    {
        try { OnReadoutShown(shown); } catch (Exception ex) { ChassisLog.Write("readout hook failed: " + ex.Message); }
    }

    void StopReadout()
    {
        var readout = _readout;
        _readout = null;
        readout?.Dispose();
    }

    void ReadoutClicked()
    {
        if (_exiting) return;
        FinishHiddenStart();
        if (IsPopup) TogglePopup();
        else RestoreFromTray();
    }

    void ShowMenuAtPointer()
    {
        if (_exiting || _menu == null) return;
        _menu.Show(Forms.Cursor.Position);
        SetForegroundWindow(_menu.Handle);   // so a click anywhere else closes it
    }

    /// <summary>The tray icon in front of the readout's values, kept in step with SetTrayIcon.</summary>
    void ReadoutIcon(System.Drawing.Icon icon)
    {
        if (Options.Readout.Count == 0) return;
        // not disposed when replaced: the readout's own thread may still be drawing it
        try { using var small = new System.Drawing.Icon(icon, 32, 32); _readoutIcon = small.ToBitmap(); }
        catch (Exception ex) { ChassisLog.Write("readout icon not read: " + ex.Message); return; }
        PushReadout();
    }

    /// <summary>A choice made outside the page (the tray menu): save it, apply it and tell the page.</summary>
    void ReadoutChoice(bool on, string[] off)
    {
        Settings.Set("readout", on);
        Settings.Set("readoutOff", off);
        Settings.Save();
        ApplyReadout();
        Post(new { type = "chassis.app", app = new { readout = on, readoutOff = off } });
    }

    void AddReadoutItems(Forms.ContextMenuStrip menu)
    {
        var show = new Forms.ToolStripMenuItem("Taskbar readout");
        show.Click += (_, _) => ReadoutChoice(!ReadoutOn, ReadoutOff());
        var fields = Options.Readout.Select(f =>
        {
            var item = new Forms.ToolStripMenuItem("Readout shows " + char.ToLowerInvariant(f.Name[0]) + f.Name[1..]) { Tag = f.Key };
            item.Click += (_, _) =>
            {
                var off = ReadoutOff().ToList();
                if (!off.Remove(f.Key)) off.Add(f.Key);
                ReadoutChoice(ReadoutOn, off.ToArray());
            };
            return item;
        }).ToList();
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add(show);
        foreach (var item in fields) menu.Items.Add(item);
        void Sync()
        {
            show.Checked = ReadoutOn;
            foreach (var item in fields)
            {
                item.Checked = !ReadoutOff().Contains((string)item.Tag!);
                item.Available = ReadoutOn;
            }
        }
        Sync();
        menu.Opening += (_, _) => Sync();
    }

    object? ReadoutHello() => Options.Readout.Count == 0 ? null
        : new { fields = Options.Readout.Select(f => new { f.Key, f.Name }).ToArray(), problem = _readoutProblem };

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
}
