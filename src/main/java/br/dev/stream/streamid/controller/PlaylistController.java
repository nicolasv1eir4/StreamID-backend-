package br.dev.stream.streamid.controller;

import br.dev.stream.streamid.controller.MidiaController.MidiaResponse;
import br.dev.stream.streamid.model.Midia;
import br.dev.stream.streamid.model.Playlist;
import br.dev.stream.streamid.model.Usuario;
import br.dev.stream.streamid.repository.MidiaRepository;
import br.dev.stream.streamid.repository.PlaylistRepository;
import br.dev.stream.streamid.repository.UsuarioRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

@CrossOrigin(origins = "*")
@RestController
@RequestMapping("/api/playlists")
public class PlaylistController {

    public record CriarPlaylistRequest(String nome, String descricao, List<Long> midiaIds) {}
    public record PlaylistResponse(Long id, String nome, String descricao, boolean ativa, List<MidiaResponse> midias) {}

    private final PlaylistRepository playlistRepository;
    private final UsuarioRepository usuarioRepository;
    private final MidiaRepository midiaRepository;

    public PlaylistController(PlaylistRepository playlistRepository,
                              UsuarioRepository usuarioRepository,
                              MidiaRepository midiaRepository) {
        this.playlistRepository = playlistRepository;
        this.usuarioRepository = usuarioRepository;
        this.midiaRepository = midiaRepository;
    }

    private PlaylistResponse paraResposta(Playlist p) {
        Long uid = p.getUsuario().getId();
        List<MidiaResponse> itens = p.getMidias().stream()
                .map(m -> {
                    String urlFinal = (m.getUrlExterna() != null && !m.getUrlExterna().isBlank())
                            ? m.getUrlExterna()
                            : "api/midias/" + m.getId() + "/arquivo?usuarioId=" + uid;

                    return new MidiaResponse(
                            m.getId(), m.getTitulo(), m.getNomeOriginal(), m.getTipoMime(),
                            m.getTamanho(), m.getDataUpload(), urlFinal);
                })
                .toList();
        return new PlaylistResponse(p.getId(), p.getNome(), p.getDescricao(), p.isAtiva(), itens);
    }

    @GetMapping
    public List<PlaylistResponse> listar(@RequestParam Long usuarioId) {
        return playlistRepository.findByUsuarioId(usuarioId).stream()
                .map(this::paraResposta)
                .toList();
    }

    @PostMapping
    public ResponseEntity<PlaylistResponse> criar(@RequestParam Long usuarioId,
                                                  @RequestBody CriarPlaylistRequest req) {
        Usuario usuario = usuarioRepository.findById(usuarioId).orElse(null);
        if (usuario == null || req.nome() == null || req.nome().isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        Playlist playlist = new Playlist();
        playlist.setNome(req.nome().trim());
        playlist.setDescricao(req.descricao());
        playlist.setAtiva(true);
        playlist.setUsuario(usuario);

        if (req.midiaIds() != null && !req.midiaIds().isEmpty()) {
            List<Midia> encontradas = new ArrayList<>();
            for (Long midiaId : req.midiaIds()) {
                midiaRepository.findByIdAndUsuarioId(midiaId, usuarioId).ifPresent(encontradas::add);
            }
            playlist.setMidias(encontradas);
        }

        Playlist salva = playlistRepository.save(playlist);
        return ResponseEntity.ok(paraResposta(salva));
    }

    @PatchMapping("/{id}/ativa")
    public ResponseEntity<PlaylistResponse> alternarAtiva(@PathVariable Long id,
                                                          @RequestParam boolean ativa) {
        return playlistRepository.findById(id).map(p -> {
            p.setAtiva(ativa);
            return ResponseEntity.ok(paraResposta(playlistRepository.save(p)));
        }).orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> excluir(@PathVariable Long id) {
        if (!playlistRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        playlistRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}