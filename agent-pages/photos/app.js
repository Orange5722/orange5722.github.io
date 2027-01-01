(function () {
  "use strict";

  const API = "https://api.oorange.cn";
  const $ = (id) => document.getElementById(id);
  let state = { user: null, folders: [], photos: [], notes: [] };
  let selectedFolderId = null;
  let currentPhotoId = null;
  let folderMode = "create";
  let editingFolderId = null;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function token() { return APS.token(); }

  async function api(path, options = {}) {
    const headers = { Authorization: "Bearer " + token() };
    let body;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }
    const res = await fetch(API + path, {
      method: options.method || "GET",
      headers,
      body,
      cache: "no-store"
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function isWife(author, role) {
    return (role && role === "lover") || String(author || "").toLowerCase() === "lsn";
  }

  function authorName(author, role) {
    return isWife(author, role) ? "老婆大人" : String(author || "未知");
  }

  function authorBadge(author, role) {
    const wife = isWife(author, role);
    return `<span class="author${wife ? " wife" : ""}">${esc(authorName(author, role))}</span>`;
  }

  function roleFor(author) {
    return String(author || "").toLowerCase() === "lsn" ? "lover" : "admin";
  }

  function fmtTime(ts) {
    if (!ts) return "";
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).format(new Date(ts * 1000));
  }

  function notesFor(photoId) {
    return state.notes.filter((n) => Number(n.photo_id) === Number(photoId));
  }

  function noteHtml(n, removable) {
    return `<div class="note-line">${authorBadge(n.author, n.role)}<span class="note-text">：${esc(n.text)}</span>${removable ? `<button class="note-delete" type="button" data-note-id="${n.id}">删除</button>` : ""}</div>`;
  }

  function selectedFolder() {
    return state.folders.find((f) => Number(f.id) === Number(selectedFolderId)) || null;
  }

  function renderWho() {
    const u = state.user || {};
    const wife = u.role === "lover" || String(u.username || "").toLowerCase() === "lsn";
    const badge = wife ? "老婆大人" : (u.role === "admin" ? "管理员" : "已登录");
    $("whoLine").innerHTML = `${esc(u.username || "")} <span class="badge${wife ? " wife" : ""}">${esc(badge)}</span>`;
  }

  function renderFolders() {
    const host = $("folderList");
    if (!state.folders.length) {
      host.innerHTML = `<div class="empty" style="min-height:120px"><strong>还没有文件夹</strong>点击“新建”创建一个</div>`;
      return;
    }
    host.innerHTML = state.folders.map((f) => `
      <button class="folder-item${Number(f.id) === Number(selectedFolderId) ? " active" : ""}" type="button" data-folder-id="${f.id}">
        <span>${esc(f.name)}</span><span class="count">${Number(f.photo_count) || 0}</span>
      </button>
    `).join("");
  }

  function emptyGallery(text) {
    return `<div class="empty"><strong>这里还没有照片</strong>${esc(text)}</div>`;
  }

  function photoCard(p) {
    const notes = notesFor(p.id);
    const visible = notes.slice(0, 2).map((n) => noteHtml(n, false)).join("");
    const more = notes.length > 2 ? `<div class="note-line">还有 ${notes.length - 2} 条备注</div>` : "";
    return `<article class="photo-card" data-photo-id="${p.id}">
      <button class="photo-thumb" type="button" data-action="preview" aria-label="预览 ${esc(p.filename)}">
        <img src="${esc(p.cdn_url)}" alt="${esc(p.filename)}" loading="lazy">
      </button>
      <div class="photo-body">
        <div class="photo-name" title="${esc(p.filename)}">${esc(p.filename)}</div>
        <div class="photo-meta">${authorBadge(p.uploaded_by, roleFor(p.uploaded_by))}<span>· ${esc(fmtTime(p.created_at))}</span></div>
        <div class="photo-actions">
          <button class="btn" type="button" data-action="preview">预览</button>
          <button class="btn" type="button" data-action="notes">备注</button>
          <button class="btn" type="button" data-action="download">下载</button>
          <button class="btn danger" type="button" data-action="delete">删除</button>
        </div>
        ${visible || more ? `<div class="photo-notes">${visible}${more}</div>` : ""}
      </div>
    </article>`;
  }

  function renderGallery() {
    const folder = selectedFolder();
    if (!folder) {
      $("folderTitle").textContent = "未选择文件夹";
      $("folderMeta").textContent = "先新建一个文件夹";
      $("photoGrid").innerHTML = emptyGallery("新建文件夹后就可以上传照片了。");
      $("renameFolderBtn").disabled = true;
      $("deleteFolderBtn").disabled = true;
      return;
    }
    const photos = state.photos.filter((p) => Number(p.folder_id) === Number(folder.id));
    $("folderTitle").textContent = folder.name;
    $("folderMeta").textContent = `${photos.length} 张照片 · 创建于 ${fmtTime(folder.created_at)}`;
    $("renameFolderBtn").disabled = false;
    $("deleteFolderBtn").disabled = false;
    $("photoGrid").innerHTML = photos.length
      ? photos.map(photoCard).join("")
      : emptyGallery("在右上角点击“上传照片”，把你们的回忆放进来。");
  }

  function render() {
    renderWho();
    renderFolders();
    renderGallery();
  }

  function ensureSelection() {
    if (selectedFolder()) return;
    selectedFolderId = state.folders.length ? state.folders[0].id : null;
  }

  async function loadState(keepSelection = true) {
    const data = await api("/api/couple-photos/state");
    state = data;
    if (!keepSelection || !selectedFolder()) ensureSelection();
    render();
    if (currentPhotoId) renderPhotoDialog();
  }

  function openFolderDialog(mode, folder) {
    folderMode = mode;
    editingFolderId = folder ? folder.id : null;
    $("folderDialogTitle").textContent = mode === "rename" ? "重命名文件夹" : "新建文件夹";
    $("folderNameInput").value = folder ? folder.name : "";
    $("folderMsg").textContent = "";
    $("folderMsg").className = "form-msg";
    $("folderDialog").showModal();
    setTimeout(() => $("folderNameInput").focus(), 60);
  }

  async function saveFolder() {
    const name = $("folderNameInput").value.trim();
    const msg = $("folderMsg");
    if (!name) { msg.textContent = "请输入文件夹名称"; return; }
    msg.className = "form-msg";
    msg.textContent = "保存中…";
    try {
      if (folderMode === "rename") {
        await api("/api/couple-photos/folders/" + editingFolderId, { method: "PUT", body: { name } });
      } else {
        const res = await api("/api/couple-photos/folders", { method: "POST", body: { name } });
        selectedFolderId = res.folder.id;
      }
      $("folderDialog").close();
      await loadState();
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  async function folderAction(action) {
    const folder = selectedFolder();
    if (!folder) return;
    if (action === "rename") {
      openFolderDialog("rename", folder);
      return;
    }
    if (action === "delete") {
      if (!confirm(`确认删除文件夹“${folder.name}”？文件夹内还有照片时不能删除。`)) return;
      try {
        await api("/api/couple-photos/folders/" + folder.id, { method: "DELETE" });
        selectedFolderId = null;
        await loadState(false);
      } catch (e) {
        alert(e.message);
      }
    }
  }

  function renderPhotoMeta(p) {
    $("photoBig").src = p.cdn_url;
    $("photoBig").alt = p.filename;
    $("photoTitle").textContent = p.filename;
    $("photoMeta").textContent = `上传：${authorName(p.uploaded_by, roleFor(p.uploaded_by))} · ${fmtTime(p.created_at)}`;
    $("photoMsg").textContent = "";
    $("photoMsg").className = "form-msg";
    $("noteInput").value = "";
  }

  function renderPhotoNotes() {
    const p = state.photos.find((x) => Number(x.id) === Number(currentPhotoId));
    if (!p) return;
    const notes = notesFor(p.id);
    $("photoNotes").innerHTML = notes.length ? notes.map((n) => noteHtml(n, true)).join("") : `<div class="note-line">还没有备注，写第一条吧。</div>`;
  }

  function renderPhotoDialog() {
    const p = state.photos.find((x) => Number(x.id) === Number(currentPhotoId));
    if (!p) return;
    renderPhotoMeta(p);
    renderPhotoNotes();
  }

  function openPhotoDialog(id) {
    currentPhotoId = Number(id);
    const p = state.photos.find((x) => Number(x.id) === currentPhotoId);
    if (!p) return;
    renderPhotoDialog();
    if (!$("photoDialog").open) $("photoDialog").showModal();
  }

  async function addNote() {
    const text = $("noteInput").value.trim();
    const msg = $("photoMsg");
    if (!text) { msg.textContent = "备注不能为空"; return; }
    msg.className = "form-msg";
    msg.textContent = "保存中…";
    try {
      const res = await api("/api/couple-photos/photos/" + currentPhotoId + "/notes", { method: "POST", body: { text } });
      state.notes.push(res.note);
      $("noteInput").value = "";
      msg.className = "form-msg ok";
      msg.textContent = "备注已添加";
      renderPhotoNotes();
      renderGallery();
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  async function deleteNote(noteId) {
    if (!confirm("确认删除这条备注？")) return;
    try {
      await api("/api/couple-photos/notes/" + noteId, { method: "DELETE" });
      state.notes = state.notes.filter((n) => Number(n.id) !== Number(noteId));
      renderPhotoNotes();
      renderGallery();
    } catch (e) {
      alert(e.message);
    }
  }

  async function deletePhoto(photoId) {
    const p = state.photos.find((x) => Number(x.id) === Number(photoId));
    if (!p) return;
    if (!confirm(`确认删除照片“${p.filename}”？这也会从 GitHub 删除文件。`)) return;
    try {
      await api("/api/couple-photos/photos/" + photoId, { method: "DELETE" });
      state.photos = state.photos.filter((x) => Number(x.id) !== Number(photoId));
      state.notes = state.notes.filter((n) => Number(n.photo_id) !== Number(photoId));
      if (Number(currentPhotoId) === Number(photoId)) {
        currentPhotoId = null;
        $("photoDialog").close();
      }
      await loadState();
    } catch (e) {
      alert(e.message);
    }
  }

  async function downloadPhoto(p) {
    try {
      const res = await fetch(p.cdn_url, { cache: "no-store" });
      if (!res.ok) throw new Error("下载失败");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = p.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e) {
      window.open(p.cdn_url, "_blank", "noopener");
    }
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const src = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const max = 1800;
          const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(src);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        } catch (e) {
          URL.revokeObjectURL(src);
          reject(e);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(src);
        reject(new Error("无法读取这张图片"));
      };
      img.src = src;
    });
  }

  async function uploadFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    if (!selectedFolderId) {
      $("uploadStatus").textContent = "请先选择或新建文件夹";
      return;
    }
    const status = $("uploadStatus");
    let ok = 0;
    for (let i = 0; i < list.length; i++) {
      status.textContent = `正在压缩并上传 ${i + 1}/${list.length}：${list[i].name}`;
      try {
        const dataUrl = await compressImage(list[i]);
        await api("/api/couple-photos/upload", {
          method: "POST",
          body: { folder_id: selectedFolderId, filename: list[i].name, data_url: dataUrl }
        });
        ok++;
      } catch (e) {
        status.textContent = `第 ${i + 1} 张失败：${e.message}`;
        break;
      }
    }
    if (ok === list.length) status.textContent = `已上传 ${ok} 张照片`;
    else if (ok) status.textContent = `已上传 ${ok}/${list.length} 张，后面失败了`;
    $("fileInput").value = "";
    await loadState();
  }

  function bind() {
    renderWho();
    $("refreshBtn").addEventListener("click", () => loadState().catch((e) => alert(e.message)));
    $("logoutBtn").addEventListener("click", () => APS.logout());
    $("newFolderBtn").addEventListener("click", () => openFolderDialog("create"));
    $("renameFolderBtn").addEventListener("click", () => folderAction("rename"));
    $("deleteFolderBtn").addEventListener("click", () => folderAction("delete"));
    $("saveFolderBtn").addEventListener("click", saveFolder);
    $("folderForm").addEventListener("submit", (event) => { event.preventDefault(); saveFolder(); });

    $("folderList").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-folder-id]");
      if (!btn) return;
      selectedFolderId = Number(btn.dataset.folderId);
      render();
    });

    $("photoGrid").addEventListener("click", (event) => {
      const card = event.target.closest("[data-photo-id]");
      if (!card) return;
      const photoId = Number(card.dataset.photoId);
      const actionBtn = event.target.closest("[data-action]");
      const action = actionBtn ? actionBtn.dataset.action : null;
      if (!action || action === "preview" || action === "notes") {
        openPhotoDialog(photoId);
        if (action === "notes") setTimeout(() => $("noteInput").focus(), 80);
        return;
      }
      const p = state.photos.find((x) => Number(x.id) === photoId);
      if (action === "download" && p) downloadPhoto(p);
      if (action === "delete") deletePhoto(photoId);
    });

    $("fileInput").addEventListener("change", (event) => {
      uploadFiles(event.target.files);
    });

    $("addNoteBtn").addEventListener("click", addNote);
    $("downloadPhotoBtn").addEventListener("click", () => {
      const p = state.photos.find((x) => Number(x.id) === Number(currentPhotoId));
      if (p) downloadPhoto(p);
    });
    $("deletePhotoBtn").addEventListener("click", () => {
      if (currentPhotoId) deletePhoto(currentPhotoId);
    });
    $("photoNotes").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-note-id]");
      if (btn) deleteNote(btn.dataset.noteId);
    });

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dialog = btn.closest("dialog");
        if (dialog) dialog.close();
      });
    });
    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    });
  }

  async function boot() {
    bind();
    try {
      await loadState(false);
    } catch (e) {
      $("photoGrid").innerHTML = `<div class="empty"><strong>读取失败</strong>${esc(e.message)}</div>`;
    }
  }

  boot();
})();
