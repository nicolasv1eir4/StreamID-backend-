package br.dev.stream.streamid.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "midias")
public class Midia {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String titulo;

    @Column(nullable = false)
    private String nomeOriginal;

    @Column(unique = true) // Permite null quando a mídia for salva via link do Google Drive
    private String nomeArquivo;

    @Column(length = 1000) // Armazena o link da imagem do Google Drive
    private String urlExterna;

    @Column(nullable = false)
    private String tipoMime;

    @Column(nullable = false)
    private long tamanho;

    @Column(nullable = false)
    private LocalDateTime dataUpload;

    @JsonIgnore // Evita erro 500 de serialização Lazy ao listar mídias dentro de uma Playlist
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id")
    private Usuario usuario;

    public Midia() {}

    // Preenche automaticamente a data/hora antes de salvar no banco (corrige o erro 409)
    @PrePersist
    public void prePersist() {
        if (this.dataUpload == null) {
            this.dataUpload = LocalDateTime.now();
        }
    }

    public Long getId() { return id; }

    public String getTitulo() { return titulo; }
    public void setTitulo(String titulo) { this.titulo = titulo; }

    public String getNomeOriginal() { return nomeOriginal; }
    public void setNomeOriginal(String nomeOriginal) { this.nomeOriginal = nomeOriginal; }

    public String getNomeArquivo() { return nomeArquivo; }
    public void setNomeArquivo(String nomeArquivo) { this.nomeArquivo = nomeArquivo; }

    public String getUrlExterna() { return urlExterna; }
    public void setUrlExterna(String urlExterna) { this.urlExterna = urlExterna; }

    public String getTipoMime() { return tipoMime; }
    public void setTipoMime(String tipoMime) { this.tipoMime = tipoMime; }

    public long getTamanho() { return tamanho; }
    public void setTamanho(long tamanho) { this.tamanho = tamanho; }

    public LocalDateTime getDataUpload() { return dataUpload; }
    public void setDataUpload(LocalDateTime dataUpload) { this.dataUpload = dataUpload; }

    public Usuario getUsuario() { return usuario; }
    public void setUsuario(Usuario usuario) { this.usuario = usuario; }
}