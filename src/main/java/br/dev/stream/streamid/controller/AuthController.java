package br.dev.stream.streamid.controller;

import br.dev.stream.streamid.model.Usuario;
import br.dev.stream.streamid.repository.UsuarioRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@CrossOrigin(origins = "*")
@RestController
@RequestMapping("/api")
public class AuthController {

    public record CadastroRequest(String nome, String email, String senha) {}
    public record LoginRequest(String email, String senha) {}
    public record GoogleLoginRequest(String nome, String email) {}

    private final UsuarioRepository repo;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    public AuthController(UsuarioRepository repo) {
        this.repo = repo;
    }

    @PostMapping("/cadastro")
    public ResponseEntity<?> cadastrar(@RequestBody CadastroRequest req) {
        if (req.nome() == null || req.nome().isBlank()
                || req.email() == null || req.email().isBlank()
                || req.senha() == null || req.senha().length() < 6) {
            return ResponseEntity.badRequest()
                    .body(Map.of("erro", "Preencha todos os campos (senha com no mínimo 6 caracteres)."));
        }
        if (repo.existsByEmail(req.email())) {
            return ResponseEntity.status(409).body(Map.of("erro", "Este email já está cadastrado."));
        }

        Usuario u = new Usuario();
        u.setNome(req.nome().trim());
        u.setEmail(req.email().trim());
        u.setSenhaHash(encoder.encode(req.senha()));
        repo.saveAndFlush(u);

        return ResponseEntity.status(201).body(Map.of(
                "id", u.getId(),
                "nome", u.getNome(),
                "email", u.getEmail()
        ));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        return repo.findByEmail(req.email())
                .filter(u -> encoder.matches(req.senha(), u.getSenhaHash()))
                .<ResponseEntity<?>>map(u -> ResponseEntity.ok(Map.of(
                        "id", u.getId(),
                        "nome", u.getNome(),
                        "email", u.getEmail()
                )))
                .orElseGet(() -> ResponseEntity.status(401).body(Map.of("erro", "Email ou senha inválidos.")));
    }

    @PostMapping("/login-google")
    public ResponseEntity<?> loginGoogle(@RequestBody GoogleLoginRequest req) {
        if (req.email() == null || req.email().isBlank()) {
            return ResponseEntity.badRequest()
                    .body(Map.of("erro", "Não foi possível obter o e-mail da conta Google."));
        }

        String emailLimpo = req.email().trim();
        String nomeLimpo = (req.nome() != null && !req.nome().isBlank())
                ? req.nome().trim()
                : emailLimpo.split("@")[0];

        Usuario usuario = repo.findByEmail(emailLimpo).orElseGet(() -> {
            Usuario novo = new Usuario();
            novo.setNome(nomeLimpo);
            novo.setEmail(emailLimpo);
            novo.setSenhaHash(encoder.encode(UUID.randomUUID().toString()));
            return repo.saveAndFlush(novo);
        });

        return ResponseEntity.ok(Map.of(
                "id", usuario.getId(),
                "nome", usuario.getNome(),
                "email", usuario.getEmail()
        ));
    }
}