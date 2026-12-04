package br.dev.stream.streamid.controller;

import br.dev.stream.streamid.model.Midia;
import br.dev.stream.streamid.model.Usuario;
import br.dev.stream.streamid.repository.MidiaRepository;
import br.dev.stream.streamid.repository.UsuarioRepository;
import br.dev.stream.streamid.service.Armazenamento;

import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/midias")
public class MidiaController {

    public record MidiaResponse(
            Long id,
            String titulo,
            String nomeOriginal,
            String tipoMime,
            long tamanho,
            LocalDateTime dataUpload,
            String url
    ) {}

    public record CriarLinkRequest(String titulo, String url) {}
    public record AtualizarRequest(String titulo) {}

    private final MidiaRepository midiaRepo;
    private final UsuarioRepository usuarioRepo;
    private final Armazenamento armazenamento;

    public MidiaController(
            MidiaRepository midiaRepo,
            UsuarioRepository usuarioRepo,
            Armazenamento armazenamento) {

        this.midiaRepo = midiaRepo;
        this.usuarioRepo = usuarioRepo;
        this.armazenamento = armazenamento;
    }

    private MidiaResponse paraResposta(Midia m, Long usuarioId) {
        String urlFinal = (m.getUrlExterna() != null && !m.getUrlExterna().isBlank())
                ? m.getUrlExterna()
                : "api/midias/" + m.getId() + "/arquivo?usuarioId=" + usuarioId;

        return new MidiaResponse(
                m.getId(),
                m.getTitulo(),
                m.getNomeOriginal(),
                m.getTipoMime(),
                m.getTamanho(),
                m.getDataUpload(),
                urlFinal
        );
    }

    private static ResponseEntity<?> erro(HttpStatus status, String mensagem) {
        return ResponseEntity.status(status)
                .body(Map.of("erro", mensagem));
    }

    // CREATE (LINK ÚNICO): salva imagem individual do Google Drive
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> adicionarLink(
            @RequestParam("usuarioId") Long usuarioId,
            @RequestBody CriarLinkRequest req) {

        Usuario usuario = usuarioRepo.findById(usuarioId).orElse(null);

        if (usuario == null) {
            return erro(HttpStatus.UNAUTHORIZED, "Usuário não encontrado. Faça login novamente.");
        }

        if (req.titulo() == null || req.titulo().isBlank()) {
            return erro(HttpStatus.BAD_REQUEST, "Informe um título para a imagem.");
        }

        if (req.url() == null || req.url().isBlank()) {
            return erro(HttpStatus.BAD_REQUEST, "Informe o link da imagem.");
        }

        Midia m = new Midia();
        m.setTitulo(req.titulo().trim());
        m.setUrlExterna(req.url().trim());
        m.setNomeOriginal("Google Drive");
        m.setNomeArquivo("drive-" + UUID.randomUUID());
        m.setTipoMime("image/jpeg");
        m.setTamanho(0L);
        m.setUsuario(usuario);

        midiaRepo.save(m);

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paraResposta(m, usuarioId));
    }

    // CREATE (PASTA DO DRIVE): importa todas as imagens de uma pasta pública
    @PostMapping(value = "/pasta", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> importarPasta(
            @RequestParam("usuarioId") Long usuarioId,
            @RequestBody CriarLinkRequest req) {

        Usuario usuario = usuarioRepo.findById(usuarioId).orElse(null);

        if (usuario == null) {
            return erro(HttpStatus.UNAUTHORIZED, "Usuário não encontrado. Faça login novamente.");
        }

        if (req.url() == null || req.url().isBlank()) {
            return erro(HttpStatus.BAD_REQUEST, "Informe o link da pasta do Google Drive.");
        }

        Matcher folderMatcher = Pattern.compile("/folders/([a-zA-Z0-9_-]+)").matcher(req.url().trim());
        if (!folderMatcher.find()) {
            return erro(HttpStatus.BAD_REQUEST, "Link de pasta do Google Drive inválido.");
        }

        String folderId = folderMatcher.group(1);
        String embedUrl = "https://drive.google.com/embeddedfolderview?id=" + folderId;

        String html;
        try {
            HttpClient client = HttpClient.newBuilder()
                    .followRedirects(HttpClient.Redirect.NORMAL)
                    .connectTimeout(Duration.ofSeconds(10))
                    .build();

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(embedUrl))
                    .header("User-Agent", "Mozilla/5.0")
                    .GET()
                    .build();

            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            html = response.body();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return erro(HttpStatus.INTERNAL_SERVER_ERROR, "Operação interrompida ao acessar a pasta do Google Drive.");
        } catch (IOException e) {
            return erro(HttpStatus.BAD_GATEWAY, "Não foi possível acessar a pasta do Google Drive.");
        }

        Map<String, String> arquivosEncontrados = new LinkedHashMap<>();

        Pattern entryPattern = Pattern.compile(
                "id=\"entry-([a-zA-Z0-9_-]+)\".*?<div class=\"flip-entry-title\">(.*?)</div>",
                Pattern.DOTALL
        );
        Matcher entryMatcher = entryPattern.matcher(html);
        while (entryMatcher.find()) {
            String fileId = entryMatcher.group(1);
            String nomeArquivo = entryMatcher.group(2).replaceAll("<[^>]+>", "").trim();
            arquivosEncontrados.putIfAbsent(fileId, nomeArquivo.isBlank() ? "Imagem Drive" : nomeArquivo);
        }

        if (arquivosEncontrados.isEmpty()) {
            Matcher fallbackMatcher = Pattern.compile("/file/d/([a-zA-Z0-9_-]+)").matcher(html);
            int idx = 1;
            while (fallbackMatcher.find()) {
                String fileId = fallbackMatcher.group(1);
                if (!arquivosEncontrados.containsKey(fileId)) {
                    arquivosEncontrados.put(fileId, "Imagem " + idx++);
                }
            }
        }

        if (arquivosEncontrados.isEmpty()) {
            return erro(
                    HttpStatus.BAD_REQUEST,
                    "Nenhuma imagem encontrada. Verifique se a pasta está compartilhada como 'Qualquer pessoa com o link'."
            );
        }

        String prefixo = (req.titulo() != null && !req.titulo().isBlank()) ? req.titulo().trim() : "";
        List<MidiaResponse> adicionadas = new ArrayList<>();

        for (Map.Entry<String, String> entry : arquivosEncontrados.entrySet()) {
            String fileId = entry.getKey();
            String nomeOriginal = entry.getValue();
            String tituloFinal = prefixo.isEmpty() ? nomeOriginal : prefixo + " - " + nomeOriginal;

            Midia m = new Midia();
            m.setTitulo(tituloFinal);
            m.setUrlExterna("https://drive.google.com/thumbnail?id=" + fileId + "&sz=w1920");
            m.setNomeOriginal(nomeOriginal);
            m.setNomeArquivo("drive-" + UUID.randomUUID());
            m.setTipoMime("image/jpeg");
            m.setTamanho(0L);
            m.setUsuario(usuario);

            midiaRepo.save(m);
            adicionadas.add(paraResposta(m, usuarioId));
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(adicionadas);
    }

    // CREATE (ARQUIVO): envia mídia física
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> upload(
            @RequestParam("arquivo") MultipartFile arquivo,
            @RequestParam("usuarioId") Long usuarioId,
            @RequestParam(value = "titulo", required = false) String titulo) {

        Usuario usuario = usuarioRepo.findById(usuarioId).orElse(null);

        if (usuario == null) {
            return erro(HttpStatus.UNAUTHORIZED, "Usuário não encontrado. Faça login novamente.");
        }

        if (arquivo.isEmpty()) {
            return erro(HttpStatus.BAD_REQUEST, "O arquivo está vazio.");
        }

        String tipo = arquivo.getContentType();

        if (tipo == null || !(tipo.startsWith("image/")
                || tipo.startsWith("video/")
                || tipo.startsWith("audio/"))) {

            return erro(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Envie apenas imagem, vídeo ou áudio.");
        }

        String nomeArquivo;

        try {
            nomeArquivo = armazenamento.salvar(arquivo);
        } catch (IOException e) {
            return erro(HttpStatus.INTERNAL_SERVER_ERROR, "Falha ao gravar o arquivo no servidor.");
        }

        String original = arquivo.getOriginalFilename() == null ? "arquivo" : arquivo.getOriginalFilename();

        Midia m = new Midia();
        m.setTitulo(titulo == null || titulo.isBlank() ? original : titulo.trim());
        m.setNomeOriginal(original);
        m.setNomeArquivo(nomeArquivo);
        m.setTipoMime(tipo);
        m.setTamanho(arquivo.getSize());
        m.setUsuario(usuario);

        try {
            midiaRepo.save(m);
        } catch (RuntimeException e) {
            armazenamento.excluir(nomeArquivo);
            throw e;
        }

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paraResposta(m, usuarioId));
    }

    // READ: lista as mídias do usuário
    @GetMapping
    public List<MidiaResponse> listar(@RequestParam("usuarioId") Long usuarioId) {
        return midiaRepo.findByUsuarioIdOrderByDataUploadDesc(usuarioId)
                .stream()
                .map(m -> paraResposta(m, usuarioId))
                .toList();
    }

    // READ: dados de uma mídia
    @GetMapping("/{id}")
    public ResponseEntity<?> buscar(
            @PathVariable("id") Long id,
            @RequestParam("usuarioId") Long usuarioId) {

        return midiaRepo.findByIdAndUsuarioId(id, usuarioId)
                .<ResponseEntity<?>>map(m -> ResponseEntity.ok(paraResposta(m, usuarioId)))
                .orElseGet(() -> erro(HttpStatus.NOT_FOUND, "Mídia não encontrada."));
    }

    // READ: entrega o arquivo físico
    @GetMapping("/{id}/arquivo")
    public ResponseEntity<Resource> arquivo(
            @PathVariable("id") Long id,
            @RequestParam("usuarioId") Long usuarioId) {

        Midia m = midiaRepo.findByIdAndUsuarioId(id, usuarioId).orElse(null);

        if (m == null || m.getNomeArquivo() == null || m.getNomeArquivo().startsWith("drive-")) {
            return ResponseEntity.notFound().build();
        }

        return armazenamento.carregar(m.getNomeArquivo())
                .map(recurso -> ResponseEntity.ok()
                        .contentType(MediaType.parseMediaType(m.getTipoMime()))
                        .header(
                                HttpHeaders.CONTENT_DISPOSITION,
                                ContentDisposition.inline()
                                        .filename(m.getNomeOriginal(), StandardCharsets.UTF_8)
                                        .build()
                                        .toString()
                        )
                        .body(recurso)
                )
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    // UPDATE: renomeia o título
    @PutMapping("/{id}")
    public ResponseEntity<?> atualizar(
            @PathVariable("id") Long id,
            @RequestParam("usuarioId") Long usuarioId,
            @RequestBody AtualizarRequest req) {

        if (req.titulo() == null || req.titulo().isBlank()) {
            return erro(HttpStatus.BAD_REQUEST, "Informe um título.");
        }

        return midiaRepo.findByIdAndUsuarioId(id, usuarioId)
                .<ResponseEntity<?>>map(m -> {
                    m.setTitulo(req.titulo().trim());
                    midiaRepo.save(m);
                    return ResponseEntity.ok(paraResposta(m, usuarioId));
                })
                .orElseGet(() -> erro(HttpStatus.NOT_FOUND, "Mídia não encontrada."));
    }

    // DELETE: remove do banco e do disco
    @DeleteMapping("/{id}")
    public ResponseEntity<?> excluir(
            @PathVariable("id") Long id,
            @RequestParam("usuarioId") Long usuarioId) {

        Midia m = midiaRepo.findByIdAndUsuarioId(id, usuarioId).orElse(null);

        if (m == null) {
            return erro(HttpStatus.NOT_FOUND, "Mídia não encontrada.");
        }

        midiaRepo.delete(m);

        if (m.getNomeArquivo() != null && !m.getNomeArquivo().startsWith("drive-")) {
            armazenamento.excluir(m.getNomeArquivo());
        }

        return ResponseEntity.noContent().build();
    }
}