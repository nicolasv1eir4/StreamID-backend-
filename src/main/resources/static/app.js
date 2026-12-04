// Aponta para o Spring Boot considerando o context-path /streamid (local e Render)
const isLocalLiveServer = ['5500', '5501', '3000'].includes(window.location.port);
const API_BASE = isLocalLiveServer
    ? 'http://localhost:8080/streamid/api'
    : (window.location.pathname.startsWith('/streamid') ? '/streamid/api' : '/api');

const GOOGLE_CLIENT_ID = '635084132642-5n0n477tmrs8n3uu6nnktsmmukmou3n6.apps.googleusercontent.com';
let tokenClient;
let midiasCacheHome = [];

// ==========================================
// 1. NOTIFICAÇÕES (TOAST) E SESSÃO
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

function extrairMensagemErro(data, padrao) {
    if (!data) return padrao;
    return data.mensagem || data.erro || padrao;
}

async function tratarSessaoExpirada(res = null, origem = '') {
    let detalhe = 'Sessão expirada (servidor reiniciado). Faça login novamente.';
    if (res) {
        const data = await res.json().catch(() => null);
        if (data && (data.erro || data.mensagem)) {
            detalhe = `${data.erro || data.mensagem}${origem ? ` (${origem})` : ''}`;
        }
    }

    localStorage.removeItem('streamid_usuario_id');
    localStorage.removeItem('streamid_usuario_nome');
    localStorage.removeItem('streamid_usuario_email');
    mostrarToast(detalhe, 'erro');
    setTimeout(() => { window.location.href = 'login.html'; }, 1500);
}

function getUsuarioId() {
    const id = localStorage.getItem('streamid_usuario_id');
    return id ? Number(id) : null;
}

// ==========================================
// 2. CONVERSÃO E CARREGAMENTO DO GOOGLE DRIVE
// ==========================================
function extrairIdGoogleDrive(url) {
    if (!url) return null;
    const match = url.trim().match(/\/d\/([a-zA-Z0-9_-]+)|[?&]id=([a-zA-Z0-9_-]+)/);
    return match ? (match[1] || match[2]) : null;
}

function converterLinkGoogleDrive(url) {
    if (!url) return '';
    const fileId = extrairIdGoogleDrive(url);
    if (fileId) {
        return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1920`;
    }
    return url.trim();
}

function criarElementoImagemDrive(url, titulo = '') {
    const img = document.createElement('img');
    const fileId = extrairIdGoogleDrive(url);

    // Evita bloqueio de hotlink do Google Drive
    img.referrerPolicy = 'no-referrer';
    img.alt = titulo;
    img.title = titulo;
    img.src = converterLinkGoogleDrive(url);

    // Fallbacks automáticos caso a primeira URL falhe
    img.onerror = () => {
        if (!fileId) return;
        if (!img.dataset.tentativa) {
            img.dataset.tentativa = '1';
            img.src = `https://lh3.googleusercontent.com/d/${fileId}`;
        } else if (img.dataset.tentativa === '1') {
            img.dataset.tentativa = '2';
            img.src = `https://drive.google.com/uc?export=view&id=${fileId}`;
        }
    };

    return img;
}

// ==========================================
// 3. AUTENTICAÇÃO (LOGIN, CADASTRO E GOOGLE)
// ==========================================
function initGoogleAuth() {
    if (tokenClient) return true;

    if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: 'email profile',
            callback: async (response) => {
                if (response.error || !response.access_token) {
                    return mostrarToast('Autenticação com o Google cancelada ou falhou.', 'erro');
                }

                try {
                    // 1. Puxa nome e e-mail do perfil Google
                    const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                        headers: { Authorization: `Bearer ${response.access_token}` }
                    });

                    if (!googleRes.ok) {
                        return mostrarToast('Não foi possível obter os dados da conta Google.', 'erro');
                    }

                    const googleUser = await googleRes.json();

                    // 2. Cria ou busca o usuário no banco via Spring Boot
                    const apiRes = await fetch(`${API_BASE}/login-google`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            nome: googleUser.name,
                            email: googleUser.email
                        })
                    });

                    const data = await apiRes.json().catch(() => null);
                    if (!apiRes.ok) {
                        return mostrarToast(extrairMensagemErro(data, 'Erro ao entrar com Google.'), 'erro');
                    }

                    if (!data || !data.id) {
                        return mostrarToast('Servidor não retornou o ID do usuário.', 'erro');
                    }

                    // 3. Salva a sessão no localStorage e redireciona para a Home
                    localStorage.setItem('streamid_usuario_id', String(data.id));
                    localStorage.setItem('streamid_usuario_nome', data.nome || googleUser.name);
                    localStorage.setItem('streamid_usuario_email', data.email || googleUser.email);

                    mostrarToast(`Bem-vindo(a), ${data.nome}!`);
                    setTimeout(() => { window.location.href = 'home.html'; }, 600);
                } catch (err) {
                    mostrarToast('Erro de conexão ao autenticar com o Google.', 'erro');
                }
            },
        });
        return true;
    }
    return false;
}

window.addEventListener('load', initGoogleAuth);

document.addEventListener('DOMContentLoaded', () => {
    const btnGoogle = document.getElementById('customGoogleBtn');
    if (btnGoogle) {
        btnGoogle.addEventListener('click', () => {
            if (GOOGLE_CLIENT_ID.includes('SEU_CLIENT_ID_AQUI')) {
                return mostrarToast('Coloque o seu Client ID real do Google.', 'erro');
            }
            if (initGoogleAuth() && tokenClient) {
                tokenClient.requestAccessToken({ prompt: 'select_account' });
            } else {
                mostrarToast('SDK do Google ainda não foi carregado.', 'erro');
            }
        });
    }

    // Login -> POST /streamid/api/login
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = loginForm.querySelector('input[type="email"]').value.trim();
            const senha = loginForm.querySelector('input[type="password"]').value;

            try {
                const res = await fetch(`${API_BASE}/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, senha })
                });
                const data = await res.json();

                if (!res.ok) {
                    return mostrarToast(extrairMensagemErro(data, 'Email ou senha inválidos.'), 'erro');
                }

                localStorage.setItem('streamid_usuario_id', String(data.id));
                localStorage.setItem('streamid_usuario_nome', data.nome);
                localStorage.setItem('streamid_usuario_email', data.email || email);
                window.location.href = 'home.html';
            } catch (err) {
                mostrarToast('Erro ao conectar com o servidor Java.', 'erro');
            }
        });
    }

    // Cadastro -> POST /streamid/api/cadastro
    const cadForm = document.getElementById('cadForm');
    if (cadForm) {
        cadForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const nome = cadForm.querySelector('input[type="text"]').value.trim();
            const email = cadForm.querySelector('input[type="email"]').value.trim();
            const senha = cadForm.querySelector('input[type="password"]').value;

            try {
                const res = await fetch(`${API_BASE}/cadastro`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ nome, email, senha })
                });
                const data = await res.json();

                if (!res.ok) {
                    return mostrarToast(extrairMensagemErro(data, 'Erro ao criar conta.'), 'erro');
                }

                mostrarToast('Conta criada com sucesso!');
                setTimeout(() => { window.location.href = 'login.html'; }, 1000);
            } catch (err) {
                mostrarToast('Erro ao conectar com o servidor Java.', 'erro');
            }
        });
    }

    // Inicializa modal e roteamento das páginas
    injectModalHTML();

    if (document.getElementById('drive-upload-form')) {
        initHome();
    }
    if (document.getElementById('playlists-container')) {
        initPlaylist();
    }
    if (document.querySelector('.video-player')) {
        initPlayer();
    }

    const ehPaginaConta = window.location.pathname.includes('conta')
        || Array.from(document.querySelectorAll('h1, h2, h3')).some(el =>
            el.textContent.includes('Configurações da Conta') || el.textContent.includes('Informações de Perfil')
        );
    if (ehPaginaConta) {
        initConta();
    }
});

// ==========================================
// 4. MODAL PARA CRIAR PLAYLIST
// ==========================================
function injectModalHTML() {
    if (document.getElementById('playlist-modal')) return;

    const modalHTML = `
        <div id="playlist-modal" class="modal-overlay" style="display:none;">
            <div class="modal-card">
                <h3>Criar Nova Playlist</h3>
                <p>Insira um nome para a playlist com as imagens atuais da Home:</p>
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
// 5. LÓGICA DA HOME (LINK DE PASTA OU IMAGEM DO DRIVE)
// ==========================================
function initHome() {
    const usuarioId = getUsuarioId();
    if (!usuarioId) {
        tratarSessaoExpirada();
        return;
    }

    const driveForm = document.getElementById('drive-upload-form');
    const titleInput = document.getElementById('media-title');
    const urlInput = document.getElementById('media-url');
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    const btnNovaPlaylist = document.getElementById('btn-nova-playlist-home');

    // Remover mídia -> DELETE /streamid/api/midias/{id}
    if (gridThumbnails && !gridThumbnails.dataset.listenerAttached) {
        gridThumbnails.addEventListener('click', async (e) => {
            const btnDelete = e.target.closest('.btn-delete');
            if (!btnDelete) return;

            e.preventDefault();
            e.stopPropagation();

            const thumbDiv = btnDelete.closest('.thumbnail');
            const midiaId = Number(thumbDiv?.dataset.id);
            if (!midiaId) return;

            try {
                const res = await fetch(`${API_BASE}/midias/${midiaId}?usuarioId=${usuarioId}`, {
                    method: 'DELETE'
                });

                if (res.status === 401) return tratarSessaoExpirada(res, 'midias');

                if (!res.ok) {
                    const data = await res.json().catch(() => null);
                    return mostrarToast(extrairMensagemErro(data, 'Erro ao remover mídia.'), 'erro');
                }

                thumbDiv.remove();
                midiasCacheHome = midiasCacheHome.filter(m => m.id !== midiaId);
                mostrarToast('Mídia removida.');
            } catch (error) {
                mostrarToast('Erro de conexão ao excluir mídia.', 'erro');
            }
        });
        gridThumbnails.dataset.listenerAttached = 'true';
    }

    // Adicionar imagem única OU importar pasta inteira do Google Drive
    if (driveForm) {
        driveForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const titulo = titleInput.value.trim();
            const urlOriginal = urlInput.value.trim();
            const ehPasta = urlOriginal.includes('/folders/');

            if (!urlOriginal || (!ehPasta && !titulo)) {
                return mostrarToast('Preencha o título e a URL do Google Drive.', 'erro');
            }

            try {
                if (ehPasta) {
                    const res = await fetch(`${API_BASE}/midias/pasta?usuarioId=${usuarioId}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            titulo: titulo,
                            url: urlOriginal
                        })
                    });

                    if (res.status === 401) return tratarSessaoExpirada(res, 'pasta');

                    const data = await res.json().catch(() => null);
                    if (!res.ok) {
                        return mostrarToast(extrairMensagemErro(data, 'Erro ao importar pasta.'), 'erro');
                    }

                    [...data].reverse().forEach(item => {
                        midiasCacheHome.unshift(item);
                        renderHomeThumbnail(item, true);
                    });

                    mostrarToast(`${data.length} imagem(ns) importada(s) da pasta!`);
                    driveForm.reset();
                    return;
                }

                if ((urlOriginal.includes('drive.google.com') || urlOriginal.includes('docs.google.com')) && !extrairIdGoogleDrive(urlOriginal)) {
                    return mostrarToast('Link do Google Drive inválido. Abra a imagem, clique em Compartilhar e copie o link do arquivo.', 'erro');
                }

                const urlConvertida = converterLinkGoogleDrive(urlOriginal);

                const res = await fetch(`${API_BASE}/midias?usuarioId=${usuarioId}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        titulo: titulo,
                        url: urlConvertida
                    })
                });

                if (res.status === 401) return tratarSessaoExpirada(res, 'midias');

                const data = await res.json().catch(() => null);
                if (!res.ok) {
                    return mostrarToast(extrairMensagemErro(data, 'Erro ao salvar imagem.'), 'erro');
                }

                midiasCacheHome.unshift(data);
                renderHomeThumbnail(data, true);
                mostrarToast('Imagem adicionada com sucesso!');
                driveForm.reset();
            } catch (err) {
                mostrarToast('Erro ao enviar dados para o servidor.', 'erro');
            }
        });
    }

    // Criar playlist com as mídias cadastradas
    if (btnNovaPlaylist) {
        btnNovaPlaylist.addEventListener('click', () => {
            if (!midiasCacheHome || midiasCacheHome.length === 0) {
                mostrarToast('Adicione pelo menos uma imagem antes de criar uma playlist.', 'erro');
                return;
            }
            openModal(async (playlistName) => {
                const midiaIds = midiasCacheHome.map(m => m.id);
                await savePlaylistToBackend(usuarioId, playlistName, midiaIds);
            });
        });
    }

    loadHomeThumbnails(usuarioId);
}

async function loadHomeThumbnails(usuarioId) {
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    if (!gridThumbnails) return;
    gridThumbnails.innerHTML = '';

    try {
        const res = await fetch(`${API_BASE}/midias?usuarioId=${usuarioId}`);
        if (res.status === 401) return tratarSessaoExpirada(res, 'midias');
        if (!res.ok) return;

        midiasCacheHome = await res.json();
        midiasCacheHome.forEach(item => renderHomeThumbnail(item, false));
    } catch (err) {
        mostrarToast('Erro ao carregar mídias do servidor.', 'erro');
    }
}

function renderHomeThumbnail(item, prepend = false) {
    const gridThumbnails = document.querySelector('.grid-thumbnails');
    if (!gridThumbnails) return;

    const thumbDiv = document.createElement('div');
    thumbDiv.className = 'thumbnail';
    thumbDiv.dataset.id = item.id;

    const mediaElement = criarElementoImagemDrive(item.url, item.titulo);

    const titleBadge = document.createElement('span');
    titleBadge.className = 'thumbnail-title';
    titleBadge.textContent = item.titulo;

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'btn-delete';
    btnDelete.title = 'Remover mídia';
    btnDelete.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    thumbDiv.appendChild(mediaElement);
    thumbDiv.appendChild(titleBadge);
    thumbDiv.appendChild(btnDelete);

    if (prepend) gridThumbnails.prepend(thumbDiv);
    else gridThumbnails.appendChild(thumbDiv);
}

async function savePlaylistToBackend(usuarioId, name, midiaIds) {
    try {
        const res = await fetch(`${API_BASE}/playlists?usuarioId=${usuarioId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nome: name,
                descricao: '',
                midiaIds: midiaIds
            })
        });

        if (res.status === 401) return tratarSessaoExpirada(res, 'playlists');

        if (!res.ok) {
            const data = await res.json().catch(() => null);
            return mostrarToast(extrairMensagemErro(data, 'Erro ao criar playlist.'), 'erro');
        }
        mostrarToast(`Playlist "${name}" criada com sucesso!`);
    } catch (err) {
        mostrarToast('Erro de conexão ao salvar playlist.', 'erro');
    }
}

// ==========================================
// 6. LÓGICA DA PÁGINA PLAYLIST (PLAYLIST.HTML)
// ==========================================
function initPlaylist() {
    const usuarioId = getUsuarioId();
    if (!usuarioId) {
        window.location.href = 'login.html';
        return;
    }

    const btnNovaPlaylist = document.getElementById('btn-nova-playlist-page');
    loadPlaylistsList(usuarioId);

    if (btnNovaPlaylist) {
        btnNovaPlaylist.addEventListener('click', async () => {
            const res = await fetch(`${API_BASE}/midias?usuarioId=${usuarioId}`);
            if (res.status === 401) return tratarSessaoExpirada(res, 'midias');
            const midias = res.ok ? await res.json() : [];

            if (!midias || midias.length === 0) {
                mostrarToast('Não há mídias na Home para criar uma nova playlist.', 'erro');
                return;
            }
            openModal(async (playlistName) => {
                await savePlaylistToBackend(usuarioId, playlistName, midias.map(m => m.id));
                loadPlaylistsList(usuarioId);
            });
        });
    }
}

async function loadPlaylistsList(usuarioId) {
    const container = document.getElementById('playlists-container');
    if (!container) return;
    container.innerHTML = '';

    try {
        const res = await fetch(`${API_BASE}/playlists?usuarioId=${usuarioId}`);
        if (res.status === 401) return tratarSessaoExpirada(res, 'playlists');
        const playlists = res.ok ? await res.json() : [];

        if (playlists.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                    <h3>Nenhuma playlist criada</h3>
                    <p>Adicione imagens na página Home e clique em "+ Nova Playlist" para organizar as suas exibições.</p>
                </div>
            `;
            return;
        }

        playlists.forEach((pl) => {
            const card = document.createElement('div');
            card.className = 'playlist-card';

            const isChecked = !!pl.ativa;
            const totalItens = pl.midias ? pl.midias.length : 0;

            card.innerHTML = `
                <div class="playlist-header">
                    <div>
                        <div class="playlist-title-row">
                            <h3 class="playlist-title">${pl.nome}</h3>
                            <span class="badge-status ${isChecked ? 'active' : 'inactive'}">
                                ${isChecked ? 'Em Exibição' : 'Inativa'}
                            </span>
                        </div>
                        <span class="playlist-meta">${totalItens} mídia(s)</span>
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

            card.querySelector('.toggle-input').onchange = async (evt) => {
                await fetch(`${API_BASE}/playlists/${pl.id}/ativa?ativa=${evt.target.checked}`, {
                    method: 'PATCH'
                });
                mostrarToast(evt.target.checked ? 'Playlist colocada em exibição.' : 'Playlist desativada.');
                loadPlaylistsList(usuarioId);
            };

            card.querySelector('.btn-delete-pl').onclick = async () => {
                if (!confirm('Deseja realmente excluir esta playlist?')) return;
                await fetch(`${API_BASE}/playlists/${pl.id}`, { method: 'DELETE' });
                mostrarToast('Playlist excluída com sucesso.');
                loadPlaylistsList(usuarioId);
            };

            const grid = card.querySelector('.grid-thumbnails');
            (pl.midias || []).forEach((item) => {
                const thumb = document.createElement('div');
                thumb.className = 'thumbnail';

                const el = criarElementoImagemDrive(item.url, item.titulo);
                const titleBadge = document.createElement('span');
                titleBadge.className = 'thumbnail-title';
                titleBadge.textContent = item.titulo;

                thumb.appendChild(el);
                thumb.appendChild(titleBadge);
                grid.appendChild(thumb);
            });

            container.appendChild(card);
        });
    } catch (err) {
        mostrarToast('Erro ao carregar playlists.', 'erro');
    }
}

// ==========================================
// 7. LÓGICA DO REPRODUTOR (PLAY.HTML)
// ==========================================
async function initPlayer() {
    const videoPlayer = document.querySelector('.video-player');
    const controls = document.querySelectorAll('.btn-control');
    const usuarioId = getUsuarioId();
    if (!videoPlayer || !usuarioId) return;

    try {
        const resPl = await fetch(`${API_BASE}/playlists?usuarioId=${usuarioId}`);
        if (resPl.status === 401) return tratarSessaoExpirada(resPl, 'playlists');
        const playlists = resPl.ok ? await resPl.json() : [];
        const activePlaylist = playlists.find(p => p.ativa && p.midias && p.midias.length > 0);

        if (activePlaylist) {
            startPlayerSlideshow(activePlaylist.midias);
        } else {
            const resMidia = await fetch(`${API_BASE}/midias?usuarioId=${usuarioId}`);
            if (resMidia.status === 401) return tratarSessaoExpirada(resMidia, 'midias');
            const midias = resMidia.ok ? await resMidia.json() : [];

            if (!midias || midias.length === 0) {
                videoPlayer.innerHTML = '<span>NENHUMA MÍDIA EM REPRODUÇÃO</span>';
                return;
            }
            startPlayerSlideshow(midias);
        }
    } catch (err) {
        videoPlayer.innerHTML = '<span>ERRO AO CARREGAR MÍDIAS</span>';
    }

    function startPlayerSlideshow(files) {
        let currentIndex = 0;
        let slideTimer = null;
        let isPlaying = true;
        const imageDelay = 10000;

        function showMedia(index) {
            clearTimeout(slideTimer);
            const fileData = files[index];
            if (!fileData) return;

            videoPlayer.innerHTML = '';

            const mediaEl = criarElementoImagemDrive(fileData.url, fileData.titulo);
            mediaEl.style.width = '100%';
            mediaEl.style.height = '100%';
            mediaEl.style.objectFit = 'contain';
            videoPlayer.appendChild(mediaEl);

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

            if (isPlaying) {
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
                controls[1].textContent = isPlaying ? 'Pause' : 'Play';
                controls[1].style.background = isPlaying ? 'var(--primary)' : '#ef4444';
                controls[1].style.borderColor = isPlaying ? 'var(--primary)' : '#ef4444';

                if (isPlaying) showMedia(currentIndex);
                else clearTimeout(slideTimer);
            };
            controls[1].textContent = 'Pause';

            controls[2].onclick = nextMedia;
        }

        showMedia(currentIndex);
    }
}

// ==========================================
// 8. LÓGICA DA PÁGINA CONTA (CONTA.HTML)
// ==========================================
async function initConta() {
    const usuarioId = getUsuarioId();
    if (!usuarioId) {
        tratarSessaoExpirada();
        return;
    }

    const todosInputs = Array.from(document.querySelectorAll('input'));
    const textInputs = todosInputs.filter(i => i.type === 'text');
    const emailInputs = todosInputs.filter(i => i.type === 'email');
    const senhasInputs = todosInputs.filter(i => i.type === 'password');

    const nomeInput = document.getElementById('perfil-nome') || textInputs[0];
    const emailInput = document.getElementById('perfil-email') || emailInputs[0];
    const novaSenhaInput = document.getElementById('nova-senha') || senhasInputs[0];
    const confirmarSenhaInput = document.getElementById('confirmar-senha') || senhasInputs[1];

    if (nomeInput) nomeInput.removeAttribute('readonly');
    if (emailInput) emailInput.removeAttribute('readonly');

    // Preenche com o que já está no localStorage enquanto busca do banco
    const nomeCache = localStorage.getItem('streamid_usuario_nome');
    const emailCache = localStorage.getItem('streamid_usuario_email');
    if (nomeInput && nomeCache) nomeInput.value = nomeCache;
    if (emailInput && emailCache) emailInput.value = emailCache;

    // Busca os dados reais do banco de dados -> GET /streamid/api/usuarios/{id}
    try {
        const res = await fetch(`${API_BASE}/usuarios/${usuarioId}`);
        if (res.status === 401) return tratarSessaoExpirada(res, 'usuarios');

        if (res.ok) {
            const usuario = await res.json();
            if (nomeInput && usuario.nome) nomeInput.value = usuario.nome;
            if (emailInput && usuario.email) emailInput.value = usuario.email;
            if (usuario.nome) localStorage.setItem('streamid_usuario_nome', usuario.nome);
            if (usuario.email) localStorage.setItem('streamid_usuario_email', usuario.email);
        }
    } catch (err) {
        // Mantém os dados do localStorage caso ocorra falha momentânea
    }

    const botoes = Array.from(document.querySelectorAll('button'));
    const btnSair = document.getElementById('btn-sair')
        || botoes.find(b => b.textContent.trim().toLowerCase().includes('sair'));
    const btnGuardar = document.getElementById('btn-guardar')
        || botoes.find(b => b.textContent.trim().toLowerCase().includes('guardar'));

    if (btnSair) {
        btnSair.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.removeItem('streamid_usuario_id');
            localStorage.removeItem('streamid_usuario_nome');
            localStorage.removeItem('streamid_usuario_email');
            mostrarToast('Sessão encerrada.');
            setTimeout(() => { window.location.href = 'login.html'; }, 800);
        });
    }

    let salvandoConta = false;

    const salvarAlteracoes = async (e) => {
        if (e) e.preventDefault();
        if (salvandoConta) return;

        const nome = nomeInput ? nomeInput.value.trim() : '';
        const email = emailInput ? emailInput.value.trim() : '';
        const novaSenha = novaSenhaInput ? novaSenhaInput.value : '';
        const confirmarSenha = confirmarSenhaInput ? confirmarSenhaInput.value : '';

        if (!nome || !email) {
            return mostrarToast('Preencha o nome e o e-mail.', 'erro');
        }

        if (novaSenha || confirmarSenha) {
            if (novaSenha !== confirmarSenha) {
                return mostrarToast('As senhas digitadas não coincidem.', 'erro');
            }
            if (novaSenha.length < 6) {
                return mostrarToast('A nova senha deve ter pelo menos 6 caracteres.', 'erro');
            }
        }

        salvandoConta = true;

        try {
            const res = await fetch(`${API_BASE}/usuarios/${usuarioId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nome: nome,
                    email: email,
                    senha: novaSenha || null
                })
            });

            if (res.status === 401) return tratarSessaoExpirada(res, 'usuarios');

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                return mostrarToast(extrairMensagemErro(data, 'Erro ao atualizar conta.'), 'erro');
            }

            localStorage.setItem('streamid_usuario_nome', data.nome);
            localStorage.setItem('streamid_usuario_email', data.email);
            if (novaSenhaInput) novaSenhaInput.value = '';
            if (confirmarSenhaInput) confirmarSenhaInput.value = '';

            mostrarToast('Alterações guardadas com sucesso!');
        } catch (err) {
            mostrarToast('Erro de conexão ao salvar alterações.', 'erro');
        } finally {
            salvandoConta = false;
        }
    };

    if (btnGuardar) {
        btnGuardar.addEventListener('click', salvarAlteracoes);
        const formConta = btnGuardar.closest('form');
        if (formConta) {
            formConta.addEventListener('submit', salvarAlteracoes);
        }
    }
}