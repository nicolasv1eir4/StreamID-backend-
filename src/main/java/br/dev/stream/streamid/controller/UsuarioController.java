package br.dev.stream.streamid.controller;

import br.dev.stream.streamid.model.Usuario;
import br.dev.stream.streamid.repository.UsuarioRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/usuarios")
public class UsuarioController {

    public record UsuarioResponse(Long id, String nome, String email) {}
    public record AtualizarContaRequest(String nome, String email, String senha) {}

    private final UsuarioRepository usuarioRepo;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    public UsuarioController(UsuarioRepository usuarioRepo) {
        this.usuarioRepo = usuarioRepo;
    }

    // READ: busca os dados atualizados do usuário logado
    @GetMapping("/{id}")
    public ResponseEntity<?> buscar(@PathVariable("id") Long id) {
        Usuario u = usuarioRepo.findById(id).orElse(null);
        if (u == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("erro", "Usuário não encontrado. Faça login novamente."));
        }
        return ResponseEntity.ok(new UsuarioResponse(u.getId(), u.getNome(), u.getEmail()));
    }

    // UPDATE: atualiza nome, e-mail e (opcionalmente) a senha com BCrypt
    @PutMapping("/{id}")
    public ResponseEntity<?> atualizar(
            @PathVariable("id") Long id,
            @RequestBody AtualizarContaRequest req) {

        Usuario u = usuarioRepo.findById(id).orElse(null);
        if (u == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("erro", "Usuário não encontrado. Faça login novamente."));
        }

        if (req.nome() == null || req.nome().isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("erro", "Informe o seu nome."));
        }

        if (req.email() == null || req.email().isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("erro", "Informe o seu e-mail."));
        }

        String emailLimpo = req.email().trim();
        boolean emailEmUso = usuarioRepo.findByEmail(emailLimpo)
                .filter(outro -> !outro.getId().equals(id))
                .isPresent();

        if (emailEmUso) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("erro", "Este e-mail já está em uso por outra conta."));
        }

        if (req.senha() != null && !req.senha().isBlank()) {
            if (req.senha().length() < 6) {
                return ResponseEntity.badRequest()
                        .body(Map.of("erro", "A nova senha deve ter no mínimo 6 caracteres."));
            }
            u.setSenhaHash(encoder.encode(req.senha()));
        }

        u.setNome(req.nome().trim());
        u.setEmail(emailLimpo);
        usuarioRepo.save(u);

        return ResponseEntity.ok(new UsuarioResponse(u.getId(), u.getNome(), u.getEmail()));
    }
}