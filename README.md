# Tasks

A minimal task manager built with vanilla HTML, CSS and JavaScript. Add, edit, complete, delete, filter, search and sort tasks. Everything is saved in your browser.

**Live demo:** https://your-username.github.io/todo-app/

## Features
- Add tasks with a title, optional due date and priority (Low / Medium / High)
- Edit tasks inline (Save, Cancel, or Esc to cancel)
- Delete tasks or clear completed ones, with an Undo message for 5 seconds
- Filter: All, Active, Completed
- Search by title as you type
- Sort by newest, due date or priority
- Overdue tasks are clearly marked
- Task counter ("3 tasks left")
- Light and dark theme that remembers your choice and respects your system setting
- Saved in localStorage, with a notice if storage is blocked or the saved data is damaged
- Friendly empty states and validation messages
- Fully keyboard accessible, with focus kept in place after every change

## Tech
HTML, CSS and vanilla JavaScript. No frameworks and no build step.

## Run locally
Open `index.html` in your browser, or serve the folder:

```
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Deploy
Push the files to a public GitHub repository, then go to **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.

## What I learned
- Managing UI from a single state object and one render function
- Event delegation instead of one listener per button
- Keeping keyboard focus correct when the DOM is rebuilt
- Validating and cleaning data loaded from localStorage
- Building accessible, responsive, themeable UI with CSS variables
