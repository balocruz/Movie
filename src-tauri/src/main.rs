#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "diagnostics")]
use tauri::Manager;

fn main() {
    let builder = tauri::Builder::default();

    #[cfg(feature = "diagnostics")]
    let builder = builder
        .menu(|app| {
            use tauri::menu::{Menu, MenuItem, Submenu};

            let devtools_item =
                MenuItem::with_id(app, "open-devtools", "Developer Tools", true, Some("F12"))?;
            let developer_menu =
                Submenu::with_items(app, "Developer", true, &[&devtools_item])?;
            let menu = Menu::with_items(app, &[&developer_menu])?;
            Ok(menu)
        })
        .on_menu_event(|app, event| {
            if event.id() == "open-devtools" {
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }
        });

    builder
        .run(tauri::generate_context!())
        .expect("error while running MoviesHub");
}
