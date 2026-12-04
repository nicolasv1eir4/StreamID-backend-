const GOOGLE_CLIENT_ID = 'SEU_CLIENT_ID_AQUI.apps.googleusercontent.com';
let tokenClient;

// ==========================================
// FUNÇÃO GLOBAL DE NOTIFICAÇÃO (TOAST)
// ==========================================
function mostrarToast(mensagem, tipo = 'sucesso') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${tipo}`;

    const iconHtml = tipo === 'erro' 
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;

    toast.innerHTML = `${iconHtml}<span>${mensagem}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'fadeOutRight 0.3s forwards ease-out';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ==========================================
// 1. AUTENTICAÇÃO GOOGLE E FORMULÁRIOS
// ==========================================
function initGoogleAuth() {
    if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: 'email profile',
            callback: (response) => {
                if (response.access_token) {
                    mostrarToast('Login com Google bem-sucedido!');
                    window.location.href = 'home.html';
                }
            },
        });
    }
}

window.addEventListener('load', initGoogleAuth);

document.addEventListener('DOMContentLoaded', () => {
    const btnGoogle = document.getElementById('customGoogleBtn');
    if (btnGoogle) {
        btnGoogle.addEventListener('click', () => {
            if (GOOGLE_CLIENT_ID.includes('SEU_CLIENT_ID_AQUI')) {
                return mostrarToast('Coloque o seu Client ID real do Google.', 'erro');
            }
            if (tokenClient) {
                tokenClient.requestAccessToken();
            } else {
                mostrarToast('SDK do Google ainda não foi carregado.', 'erro');
            }
        });
    }

    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            window.location.href = 'home.html';
        });
    }

    const cadForm = document.getElementById('cadForm');
    if (cadForm) {
        cadForm.addEventListener('submit', (e) => {
            e.preventDefault();
            mostrarToast('Conta criada com sucesso!');
            setTimeout(() => { window.location.href = 'login.html'; }, 1000);
        });
    }
});

// ==========================================
// 2. BANCO DE DADOS LOCAL (INDEXED-DB)
// ==========================================
const dbName = "StreamID_DB";
const dbVersion = 2;
let db;

const dbRequest = indexedDB.open(dbName, dbVersion);

dbRequest.onupgradeneeded = (event) => {
    db = event.target.result;
    if (!db.objectStoreNames.contains("mediaFiles")) {
        db.createObjectStore("mediaFiles", { keyPath: "id", autoIncrement: true });
    }
    if (!db.objectStoreNames.contains("playlists")) {
        db.createObjectStore("playlists", { keyPath: "id", autoIncrement: true });
    }
};

dbRequest.onsuccess = (event) => {
    db = event.target.result;
    
    injectModalHTML();

    if (document.querySelector('.upload-area')) {
        initHome();
    }
    if (document.getElementById('playlists-container')) {
        initPlaylist();
    }
    if (document.querySelector('.video-player')) {
        initPlayer();
    }
};

dbRequest.onerror = (event) => {
    console.error("Erro ao abrir o banco de dados IndexedDB:", event.target.error);
};

// ==========================================
// 3. JANELA MODAL PARA NOMEAR PLAYLIST
// ==========================================
function injectModalHTML() {
    if (document.getElementById('playlist-modal')) return;

    const modalHTML = `
        <div id="playlist-modal" class="modal-overlay" style="display:none;">
            <div class="modal-card">
                <h3>Criar Nova Playlist</h3>
                <p>Insira um nome para a playlist com as mídias atuais da Home (na ordem em que foram adicionadas):</p>
                <input type="text" id="modal-playlist-name" placeholder="Ex: Campanha_Verao" class="modal-input">
                <div class="modal-actions">
                    <button id="modal-cancel-btn" type="button" class="btn-control">Cancelar</button>
                    <button id="modal-save-btn" type="button" class="btn-primary" style="width: auto; padding: 0 20px; height: 40px;">Salvar Playlist</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    document.getElementById('modal-cancel-btn')?.addEventListener('click', closeModal);
}

function openModal(onSaveCallback) {
    const modal = document.getElementById('playlist-modal');
    const input = document.getElementById('modal-playlist-name');
    const saveBtn = document.getElementById('modal-save-btn');

    if (!modal) return;
    input.value = '';
    modal.style.display = 'flex';

    saveBtn.onclick = () => {
        const name = input.value.trim();
        if (!name) {
            mostrarToast('Por favor, introduza um nome para a playlist.', 'erro');
            return;
        }
        closeModal();
        onSaveCallback(name);
    };
}

function closeModal() {
    const modal = document.getElementById('playlist-modal');
    if (modal) modal.style.display = 'none';
}

// ==========================================
// 4. LÓGICA DA HOME
// ==========================================
function initHome() {
    const fileUpload = document.getElementById('file-upload');
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    const btnNovaPlaylist = document.getElementById('btn-nova-playlist-home');

    if (!gridThumbnails) return;

    if (!gridThumbnails.dataset.listenerAttached) {
        gridThumbnails.addEventListener('click', function(e) {
            const btnDelete = e.target.closest('.btn-delete');
            if (!btnDelete) return;

            e.preventDefault();
            e.stopPropagation();

            const thumbDiv = btnDelete.closest('.thumbnail');
            if (!thumbDiv || !thumbDiv.dataset.id) return;

            const itemId = Number(thumbDiv.dataset.id);

            if (!db) return;

            try {
                const tx = db.transaction(["mediaFiles"], "readwrite");
                const store = tx.objectStore("mediaFiles");
                const req = store.delete(itemId);

                req.onsuccess = () => {
                    thumbDiv.remove();
                    mostrarToast('Mídia removida.');
                };
            } catch (error) {
                console.error("Erro ao excluir mídia:", error);
            }
        });
        gridThumbnails.dataset.listenerAttached = 'true';
    }

    loadHomeThumbnails();

    if (fileUpload) {
        fileUpload.addEventListener('change', (event) => {
            const files = Array.from(event.target.files);
            if (files.length === 0) return;

            const transaction = db.transaction(["mediaFiles"], "readwrite");
            const store = transaction.objectStore("mediaFiles");

            files.forEach(file => {
                const item = { name: file.name, type: file.type, blob: file, timestamp: Date.now() };
                const req = store.add(item);
                req.onsuccess = (e) => {
                    const savedId = e.target.result;
                    renderHomeThumbnail({ ...item, id: savedId });
                };
            });
            mostrarToast(`${files.length} arquivo(s) carregado(s)!`);
            fileUpload.value = '';
        });
    }

    if (btnNovaPlaylist) {
        btnNovaPlaylist.addEventListener('click', () => {
            const tx = db.transaction(["mediaFiles"], "readonly");
            tx.objectStore("mediaFiles").getAll().onsuccess = (e) => {
                const mediaItems = e.target.result;
                if (!mediaItems || mediaItems.length === 0) {
                    mostrarToast('Faça o upload de mídias antes de criar uma playlist.', 'erro');
                    return;
                }
                openModal((playlistName) => {
                    savePlaylistToDB(playlistName, mediaItems);
                });
            };
        });
    }
}

function loadHomeThumbnails() {
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    if (!gridThumbnails) return;
    gridThumbnails.innerHTML = '';

    const transaction = db.transaction(["mediaFiles"], "readonly");
    transaction.objectStore("mediaFiles").getAll().onsuccess = (e) => {
        const items = e.target.result;
        items.forEach(item => renderHomeThumbnail(item));
    };
}

function renderHomeThumbnail(item) {
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    if (!gridThumbnails) return;

    const fileUrl = URL.createObjectURL(item.blob);
    const thumbDiv = document.createElement('div');
    thumbDiv.className = 'thumbnail';
    thumbDiv.dataset.id = item.id;

    let mediaElement;
    if (item.type.startsWith('image/')) {
        mediaElement = document.createElement('img');
        mediaElement.src = fileUrl;
    } else if (item.type.startsWith('video/')) {
        mediaElement = document.createElement('video');
        mediaElement.src = fileUrl;
        mediaElement.muted = true;
    } else return;

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'btn-delete';
    btnDelete.title = 'Remover mídia';
    btnDelete.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    thumbDiv.appendChild(mediaElement);
    thumbDiv.appendChild(btnDelete);
    gridThumbnails.appendChild(thumbDiv);
}

function savePlaylistToDB(name, mediaItems) {
    const tx = db.transaction(["playlists"], "readwrite");
    const store = tx.objectStore("playlists");

    const newPlaylist = {
        name: name,
        active: true,
        items: mediaItems,
        createdAt: Date.now()
    };

    store.add(newPlaylist).onsuccess = () => {
        mostrarToast(`Playlist "${name}" criada com sucesso!`);
    };
}

// ==========================================
// 5. LÓGICA DA PÁGINA PLAYLIST (PLAYLIST.HTML)
// ==========================================
function initPlaylist() {
    const btnNovaPlaylist = document.getElementById('btn-nova-playlist-page');
    loadPlaylistsList();

    if (btnNovaPlaylist) {
        btnNovaPlaylist.addEventListener('click', () => {
            const tx = db.transaction(["mediaFiles"], "readonly");
            tx.objectStore("mediaFiles").getAll().onsuccess = (e) => {
                const mediaItems = e.target.result;
                if (!mediaItems || mediaItems.length === 0) {
                    mostrarToast('Não há mídias na Home para criar uma nova playlist.', 'erro');
                    return;
                }
                openModal((playlistName) => {
                    savePlaylistToDB(playlistName, mediaItems);
                    setTimeout(loadPlaylistsList, 200);
                });
            };
        });
    }
}

function loadPlaylistsList() {
    const container = document.getElementById('playlists-container');
    if (!container) return;
    container.innerHTML = '';

    const tx = db.transaction(["playlists"], "readonly");
    const store = tx.objectStore("playlists");

    store.getAll().onsuccess = (e) => {
        const playlists = e.target.result;

        if (playlists.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                    <h3>Nenhuma playlist criada</h3>
                    <p>Adicione mídias na página Home e clique em "+ Nova Playlist" para organizar as suas exibições.</p>
                </div>
            `;
            return;
        }

        playlists.forEach((pl) => {
            const card = document.createElement('div');
            card.className = 'playlist-card';

            const isChecked = !!pl.active;
            const dataCriacao = new Date(pl.createdAt || Date.now()).toLocaleDateString('pt-PT');
            const totalItens = pl.items ? pl.items.length : 0;

            card.innerHTML = `
                <div class="playlist-header">
                    <div>
                        <div class="playlist-title-row">
                            <h3 class="playlist-title">${pl.name}</h3>
                            <span class="badge-status ${isChecked ? 'active' : 'inactive'}">
                                ${isChecked ? 'Em Exibição' : 'Inativa'}
                            </span>
                        </div>
                        <span class="playlist-meta">${totalItens} mídia(s) • Criada a ${dataCriacao}</span>
                    </div>
                    
                    <div class="playlist-actions">
                        <label class="toggle-switch" title="Ativar/Desativar reprodução automática">
                            <input type="checkbox" ${isChecked ? 'checked' : ''} class="toggle-input">
                            <span class="toggle-slider"></span>
                            <span style="font-size: 13px;">Exibir</span>
                        </label>
                        
                        <button type="button" class="btn-delete-pl" title="Excluir Playlist">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        </button>
                    </div>
                </div>
                
                <div class="grid-thumbnails"></div>
            `;

            // Alternar estado de exibição
            const toggleInput = card.querySelector('.toggle-input');
            toggleInput.onchange = (evt) => {
                togglePlaylistActive(pl.id, evt.target.checked);
            };

            // Apagar playlist
            const btnDelete = card.querySelector('.btn-delete-pl');
            btnDelete.onclick = () => deletePlaylist(pl.id);

            // Renderizar miniaturas
            const grid = card.querySelector('.grid-thumbnails');
            pl.items.forEach((item) => {
                const fileUrl = URL.createObjectURL(item.blob);
                const thumb = document.createElement('div');
                thumb.className = 'thumbnail';

                let el;
                if (item.type.startsWith('image/')) {
                    el = document.createElement('img');
                    el.src = fileUrl;
                } else {
                    el = document.createElement('video');
                    el.src = fileUrl;
                    el.muted = true;
                }
                thumb.appendChild(el);
                grid.appendChild(thumb);
            });

            container.appendChild(card);
        });
    };
}

function togglePlaylistActive(id, isActive) {
    const tx = db.transaction(["playlists"], "readwrite");
    const store = tx.objectStore("playlists");
    store.get(id).onsuccess = (e) => {
        const pl = e.target.result;
        if (pl) {
            pl.active = isActive;
            store.put(pl).onsuccess = () => {
                mostrarToast(isActive ? 'Playlist colocada em exibição.' : 'Playlist desativada.');
                loadPlaylistsList();
            };
        }
    };
}

function deletePlaylist(id) {
    if (!confirm('Deseja realmente excluir esta playlist?')) return;
    const tx = db.transaction(["playlists"], "readwrite");
    tx.objectStore("playlists").delete(id).onsuccess = () => {
        mostrarToast('Playlist excluída com sucesso.');
        loadPlaylistsList();
    };
}

// ==========================================
// 6. LÓGICA DO REPRODUTOR (PLAY.HTML)
// ==========================================
function initPlayer() {
    const videoPlayer = document.querySelector('.video-player');
    const controls = document.querySelectorAll('.btn-control');
    if (!videoPlayer) return;

    const txPL = db.transaction(["playlists"], "readonly");
    txPL.objectStore("playlists").getAll().onsuccess = (e) => {
        const playlists = e.target.result;
        const activePlaylist = playlists.find(p => p.active);

        if (activePlaylist && activePlaylist.items && activePlaylist.items.length > 0) {
            startPlayerSlideshow(activePlaylist.items);
        } else {
            const txMedia = db.transaction(["mediaFiles"], "readonly");
            txMedia.objectStore("mediaFiles").getAll().onsuccess = (ev) => {
                const files = ev.target.result;
                if (!files || files.length === 0) {
                    videoPlayer.innerHTML = '<span>NENHUMA MÍDIA EM REPRODUÇÃO</span>';
                    return;
                }
                startPlayerSlideshow(files);
            };
        }
    };

    function startPlayerSlideshow(files) {
        let currentIndex = 0;
        let slideTimer = null;
        let isPlaying = true;
        let currentObjectUrl = null;
        const imageDelay = 10000;

        function showMedia(index) {
            clearTimeout(slideTimer);

            if (currentObjectUrl) {
                URL.revokeObjectURL(currentObjectUrl);
                currentObjectUrl = null;
            }

            const fileData = files[index];
            if (!fileData) return;

            currentObjectUrl = URL.createObjectURL(fileData.blob);
            videoPlayer.innerHTML = '';

            let mediaEl;
            const isImage = fileData.type.startsWith('image/');
            const isVideo = fileData.type.startsWith('video/');

            if (isImage) {
                mediaEl = document.createElement('img');
                mediaEl.src = currentObjectUrl;
            } else if (isVideo) {
                mediaEl = document.createElement('video');
                mediaEl.src = currentObjectUrl;
                mediaEl.autoplay = true;
                mediaEl.muted = false;
                mediaEl.controls = false;

                mediaEl.onended = () => {
                    if (isPlaying) nextMedia();
                };
                
                mediaEl.onerror = () => {
                    if (isPlaying) slideTimer = setTimeout(nextMedia, imageDelay);
                };
            }

            if (mediaEl) {
                mediaEl.style.width = '100%';
                mediaEl.style.height = '100%';
                mediaEl.style.objectFit = 'contain';
                videoPlayer.appendChild(mediaEl);
            }

            const btnFullscreen = document.createElement('button');
            btnFullscreen.type = 'button';
            btnFullscreen.className = 'btn-fullscreen';
            btnFullscreen.title = 'Ecrã Inteiro';
            btnFullscreen.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
                </svg>
            `;

            btnFullscreen.onclick = () => {
                if (!document.fullscreenElement) {
                    if (videoPlayer.requestFullscreen) videoPlayer.requestFullscreen();
                    else if (videoPlayer.webkitRequestFullscreen) videoPlayer.webkitRequestFullscreen();
                } else {
                    if (document.exitFullscreen) document.exitFullscreen();
                    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
                }
            };

            videoPlayer.appendChild(btnFullscreen);

            if (isImage && isPlaying) {
                slideTimer = setTimeout(nextMedia, imageDelay);
            }
        }

        function nextMedia() {
            currentIndex = (currentIndex + 1) % files.length;
            showMedia(currentIndex);
        }

        function prevMedia() {
            currentIndex = (currentIndex - 1 + files.length) % files.length;
            showMedia(currentIndex);
        }

        if (controls.length >= 3) {
            controls[0].onclick = prevMedia;

            controls[1].onclick = () => {
                isPlaying = !isPlaying;
                controls[1].textContent = isPlaying ? "Pause" : "Play";
                controls[1].style.background = isPlaying ? "var(--primary)" : "#ef4444";
                controls[1].style.borderColor = isPlaying ? "var(--primary)" : "#ef4444";

                const currentVideo = videoPlayer.querySelector('video');

                if (isPlaying) {
                    if (currentVideo) currentVideo.play();
                    else showMedia(currentIndex);
                } else {
                    clearTimeout(slideTimer);
                    if (currentVideo) currentVideo.pause();
                }
            };
            controls[1].textContent = "Pause";

            controls[2].onclick = nextMedia;
        }

        showMedia(currentIndex);
    }
}