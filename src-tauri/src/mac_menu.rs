// Keep native responder actions and accelerators (including text editing) when
// switching languages. AppKit owns the dynamic items under Services and Window.
use crate::models::Language;
use tauri::{
    menu::{
        AboutMetadata, Menu, PredefinedMenuItem as Item, Submenu, HELP_SUBMENU_ID,
        WINDOW_SUBMENU_ID,
    },
    AppHandle,
};

pub fn apply(app: &AppHandle, language: Language) -> tauri::Result<()> {
    let t = |en: &'static str, cn: &'static str, tw: &'static str| match language {
        Language::English => en,
        Language::Simplified => cn,
        Language::Traditional => tw,
    };
    let about = AboutMetadata {
        name: Some("CopyEverything".to_owned()),
        version: Some(app.package_info().version.to_string()),
        ..Default::default()
    };
    let app_menu = Submenu::with_items(
        app,
        "CopyEverything",
        true,
        &[
            &Item::about(
                app,
                Some(t(
                    "About CopyEverything",
                    "关于 CopyEverything",
                    "關於 CopyEverything",
                )),
                Some(about),
            )?,
            &Item::separator(app)?,
            &Item::services(app, Some(t("Services", "服务", "服務")))?,
            &Item::separator(app)?,
            &Item::hide(
                app,
                Some(t(
                    "Hide CopyEverything",
                    "隐藏 CopyEverything",
                    "隱藏 CopyEverything",
                )),
            )?,
            &Item::hide_others(app, Some(t("Hide Others", "隐藏其他", "隱藏其他項目")))?,
            &Item::separator(app)?,
            &Item::quit(
                app,
                Some(t(
                    "Quit CopyEverything",
                    "退出 CopyEverything",
                    "結束 CopyEverything",
                )),
            )?,
        ],
    )?;
    let close = t("Close Window", "关闭窗口", "關閉視窗");
    let file = Submenu::with_items(
        app,
        t("File", "文件", "檔案"),
        true,
        &[&Item::close_window(app, Some(close))?],
    )?;
    let edit = Submenu::with_items(
        app,
        t("Edit", "编辑", "編輯"),
        true,
        &[
            &Item::undo(app, Some(t("Undo", "撤销", "復原")))?,
            &Item::redo(app, Some(t("Redo", "重做", "重做")))?,
            &Item::separator(app)?,
            &Item::cut(app, Some(t("Cut", "剪切", "剪下")))?,
            &Item::copy(app, Some(t("Copy", "复制", "複製")))?,
            &Item::paste(app, Some(t("Paste", "粘贴", "貼上")))?,
            &Item::select_all(app, Some(t("Select All", "全选", "全選")))?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        t("View", "显示", "顯示方式"),
        true,
        &[&Item::fullscreen(
            app,
            Some(t("Toggle Full Screen", "切换全屏", "切換全螢幕")),
        )?],
    )?;
    let window = Submenu::with_id_and_items(
        app,
        WINDOW_SUBMENU_ID,
        t("Window", "窗口", "視窗"),
        true,
        &[
            &Item::minimize(app, Some(t("Minimize", "最小化", "縮到最小")))?,
            &Item::maximize(app, Some(t("Zoom", "缩放", "縮放")))?,
            &Item::separator(app)?,
            &Item::close_window(app, Some(close))?,
        ],
    )?;
    let help = Submenu::with_id_and_items(
        app,
        HELP_SUBMENU_ID,
        t("Help", "帮助", "輔助說明"),
        true,
        &[],
    )?;
    app.set_menu(Menu::with_items(
        app,
        &[&app_menu, &file, &edit, &view, &window, &help],
    )?)?;
    Ok(())
}
